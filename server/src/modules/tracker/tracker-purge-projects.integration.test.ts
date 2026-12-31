// #564: a project that was deleted 30 days ago loses its text for good, and
// nothing else changes.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-purge-projects.integration.test.ts
import {
	afterAll,
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";

const { currentUser, SCHEMA } = vi.hoisted(() => ({
	currentUser: { id: 0, username: "", displayName: "" },
	SCHEMA: `purge_projects_${process.pid}_${Date.now()}`,
}));

vi.mock("../../db/pool.js", async () => {
	await import("dotenv/config");
	const { createScratchPool } = await import(
		"../../db/scratch-pool-test-support.js"
	);
	return { pool: createScratchPool(SCHEMA) };
});
vi.mock("../../db/redis.js", () => ({
	getRedisClient: vi.fn(),
	connectRedis: vi.fn(),
}));
vi.mock("../../realtime.js", () => ({
	publishEvent: vi.fn().mockResolvedValue(undefined),
	clearPresence: vi.fn().mockResolvedValue(undefined),
	heartbeat: vi.fn(),
	onlineUsers: vi.fn().mockResolvedValue([]),
	sseHandler: vi.fn(),
	createRealtimeHub: vi.fn(),
	initRealtime: vi.fn(),
	workspaceEventChannel: vi.fn(),
	workspacePresenceKey: vi.fn(),
	workspacePresencePattern: vi.fn(),
}));
vi.mock("../../auth.js", async (importOriginal) => {
	const actual = await importOriginal<typeof import("../../auth.js")>();
	return {
		...actual,
		requireAuth: (req: any, _res: any, next: any) => {
			req.user = { ...currentUser };
			next();
		},
	};
});

import request from "supertest";
import { applySchema } from "../../db/migrate.js";
import { pool } from "../../db/pool.js";
import {
	createScratchSchema,
	type ScratchSchema,
} from "../../db/scratch-schema-test-support.js";
import { logger } from "../../lib/logger.js";
import { createProjectLifecycleHarness } from "./project-lifecycle-harness.test-support.js";
import { createProjectMoveHarness } from "./project-move-harness.test-support.js";
import { attach, stored, useFolder } from "./purge-harness.test-support.js";
import {
	createSubtaskHarness,
	during,
	q,
} from "./subtask-harness.test-support.js";
import { purgeTrash } from "./tracker-purge.js";
import { startTrashPurge } from "./tracker-purge-job.js";

const h = createSubtaskHarness(55990, currentUser);
const m = createProjectMoveHarness(h, vi.fn());
const p = createProjectLifecycleHarness(h, m);
const run = describe.skipIf(!process.env.RUN_INTEGRATION);

let scratch: ScratchSchema;
let folder: Awaited<ReturnType<typeof useFolder>>;

beforeAll(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	scratch = await createScratchSchema("purge_projects", { schema: SCHEMA });
	await applySchema(scratch.client);
});
beforeEach(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await h.reset();
	await p.setRole("owner");
	await q("DELETE FROM attachment_store");
	folder = await useFolder();
});
afterEach(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	vi.restoreAllMocks();
	await folder.remove();
});
afterAll(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await scratch.drop();
	await pool.end();
});

async function ok(answer: Promise<{ status: number; body: any }>) {
	const { status, body } = await answer;
	expect(status, JSON.stringify(body)).toBeLessThan(300);
	return body;
}

const versionOf = async (table: string, id: number) =>
	(await q(`SELECT version FROM ${table} WHERE id = $1`, [id]))[0].version;

/**
 * A project with "Secret" in every text of its own. Older texts are only in
 * activity by the time it is deleted.
 */
async function secretProject({ own = true } = {}) {
	const f = await p.fullProject({ own });
	// The purge knows its folder by the files that are there.
	await attach(folder.storage, f.board.id);
	const path = `/tracker/projects/${f.project}`;
	for (const n of [1, 2]) {
		await ok(
			h.patch(path, {
				name: `Secret site ${n}`,
				description: `Secret reason to exist ${n}`,
				icon: n === 1 ? "bomb" : "skull",
				version: await versionOf("tracker_projects", f.project),
			}),
		);
	}
	const phase = await ok(
		h.post(`${path}/phases`, {
			name: "Secret phase",
			subtitle: "Secret subtitle",
		}),
	);
	await m.set(f.board.id, "phase_id", phase.id);
	await ok(
		h.post(`/tracker/phases/${phase.id}/complete`, {
			version: await versionOf("tracker_phases", phase.id),
			reason: "Secret reason 1",
		}),
	);
	await ok(
		h.post(`/tracker/phases/${phase.id}/reopen`, {
			version: await versionOf("tracker_phases", phase.id),
		}),
	);
	await ok(
		h.post(`/tracker/phases/${phase.id}/complete`, {
			version: await versionOf("tracker_phases", phase.id),
			reason: "Secret reason 2",
		}),
	);
	// Deleted before the project, but its name is in a baseline.
	const early = await ok(h.post(`${path}/phases`, { name: "Secret early" }));
	await ok(
		h.post(`${path}/milestones`, {
			name: "Secret milestone",
			startDate: "2026-02-01",
			endDate: "2026-02-02",
		}),
	);
	await ok(h.post(`${path}/baselines`, { name: "Kept baseline" }));
	await ok(request(h.app).delete(h.at(`/tracker/phases/${early.id}`)));
	await q(
		"UPDATE tracker_sprints SET goal = 'Secret goal' WHERE project_id = $1",
		[f.project],
	);
	await q("UPDATE columns SET policy = 'Secret policy' WHERE project_id = $1", [
		f.project,
	]);
	await q(
		`INSERT INTO notifications (user_id, workspace_id, type, title, body, sprint_id, project_id)
		VALUES ($1, $2, 'sprint_reminder', 'Sprint 2 is planned to end today',
			'Secret site 2', $3, $4)`,
		[h.fx.member.id, h.fx.workspaceId, f.planned, f.project],
	);
	return { ...f, phase: phase.id as number, early: early.id as number };
}

/** Moves the deletion of a project, and of what went with it, into the past. */
async function age(project = h.project, by = "31 days") {
	for (const [table, column] of [
		["cards", "deleted_at"],
		["columns", "retired_at"],
		["tracker_phases", "deleted_at"],
	]) {
		const of =
			table === "cards"
				? "delete_group = (SELECT delete_group FROM tracker_projects WHERE id = $1)"
				: `project_id = $1 AND ${column} = (SELECT deleted_at FROM tracker_projects WHERE id = $1)`;
		await q(
			`UPDATE ${table} SET ${column} = ${column} - $2::interval WHERE ${of}`,
			[project, by],
		);
	}
	await q(
		"UPDATE tracker_projects SET deleted_at = deleted_at - $2::interval WHERE id = $1",
		[project, by],
	);
}

/** Every row of every table, as stored. */
async function everything() {
	const tables = await q(
		`SELECT table_name AS name FROM information_schema.tables
		WHERE table_schema = current_schema() ORDER BY 1`,
	);
	const rows: Record<string, any[]> = {};
	for (const { name } of tables) {
		rows[name] = (
			await q(`SELECT to_jsonb(t) AS row FROM "${name}" AS t ORDER BY t::text`)
		).map((entry) => entry.row);
	}
	return rows;
}
const holding = (rows: Record<string, any[]>, text: string) =>
	Object.entries(rows).flatMap(([table, all]) =>
		all
			.filter((row) => JSON.stringify(row).includes(text))
			.map((row) => [table, row]),
	);

const purge = () => purgeTrash({ acceptMissing: true });
const projectRow = async (id = h.project) =>
	(await q("SELECT * FROM tracker_projects WHERE id = $1", [id]))[0];
async function dryRun() {
	const info = vi.spyOn(logger, "info").mockImplementation(() => undefined);
	const job = startTrashPurge({
		TRASH_PURGE: "dry-run",
		TRASH_PURGE_ACCEPT_MISSING_FILES: "true",
	});
	await job.settled();
	await job.stop();
	const [counts] = info.mock.calls.find(
		([, text]) => String(text) === "trash purge: dry run",
	)! as [any, string];
	info.mockRestore();
	return counts;
}

run("the text of a purged project", () => {
	it("is gone from every table, and only text changes", async () => {
		const f = await secretProject();
		await p.removed("trash");
		await age();
		const counts = await dryRun();
		const before = await everything();
		expect(new Set(holding(before, "Secret").map(([table]) => table))).toEqual(
			new Set([
				"card_events",
				"columns",
				"notifications",
				"tracker_baselines",
				"tracker_milestones",
				"tracker_phases",
				"tracker_projects",
				"tracker_sprints",
			]),
		);

		expect(await purge()).toMatchObject({
			projectsPurged: 1,
			projectsFailed: false,
			stopped: null,
		});
		const after = await everything();
		for (const word of ["Secret", "Why we do it", "rocket", "skull", "Beta"]) {
			expect(holding(after, word), word).toEqual([]);
		}
		expect(holding(after, "Kept baseline")).not.toEqual([]);
		expect(await projectRow()).toMatchObject({
			name: "Deleted project",
			description: "",
			icon: null,
			purged_at: expect.any(Date),
		});

		// Only these fields may differ, row by row.
		const TEXT: Record<string, string[]> = {
			card_events: ["payload"],
			columns: ["policy"],
			notifications: ["body"],
			tracker_baselines: ["snapshot"],
			tracker_milestones: ["name"],
			tracker_phases: ["name", "subtitle", "completion_reason"],
			tracker_projects: ["name", "description", "icon", "purged_at"],
			tracker_sprints: ["goal"],
		};
		const CARD_PURGE = [
			"attachment_store",
			"attachments",
			"card_checklist_items",
			"card_comments",
			"cards",
			"tracker_dependencies",
		];
		const plain = (rows: any[], drop: string[] = []) =>
			rows
				.map((row) =>
					JSON.stringify(
						Object.entries(row).filter(([key]) => !drop.includes(key)),
					),
				)
				.sort();
		for (const table of Object.keys(before)) {
			if (CARD_PURGE.includes(table)) continue;
			// The titles of its purged cards go there too (#559).
			const cards = {
				notifications: ["title", "source_deleted"],
				tracker_sprint_events: ["title"],
			}[table];
			const drop = [...(TEXT[table] ?? []), ...(cards ?? [])];
			expect(plain(after[table]!, drop), table).toEqual(
				plain(before[table]!, drop),
			);
		}
		// What a dry run counted is what changed.
		const changed = (table: string, of = (_row: any) => true) => {
			const old = new Map(before[table]!.map((row) => [row.id, row]));
			return after[table]!.filter(
				(row) =>
					of(row) && JSON.stringify(row) !== JSON.stringify(old.get(row.id)),
			).length;
		};
		expect(counts.projects).toEqual({
			due: 1,
			neverListed: 0,
			activityEntries: changed("card_events", (row) =>
				/^tracker_(project|phase|milestone)_/.test(row.event_type),
			),
			notifications: changed("notifications", (row) => row.project_id !== null),
			phases: changed("tracker_phases"),
			milestones: changed("tracker_milestones"),
			sprintGoals: changed("tracker_sprints"),
			columnPolicies: changed("columns"),
			baselines: 2,
		});
		expect(counts.projects.activityEntries).toBeGreaterThan(8);

		// Names of its closed sprint and of managers stay where figures use them.
		expect(after.tracker_sprints!.map((row) => row.name)).toContain("Sprint 1");
		const [snapshot] = after
			.tracker_baselines!.filter((row) => row.name === "Kept baseline")
			.map((row) => row.snapshot);
		expect(snapshot.phases.map((row: any) => [row.id, row.name])).toEqual([
			[f.design, "Deleted phase"],
			[f.phase, "Deleted phase"],
			[f.early, "Deleted phase"],
		]);
	});

	it("changes nothing in a second run, and the schema applies over it", async () => {
		await secretProject();
		// Turns the new Phases into Epics, so the later run has nothing to do.
		// A Task cannot follow its Phase while it has an Epic of its own.
		await q("UPDATE cards SET phase_id = NULL WHERE epic_id IS NOT NULL");
		await applySchema(scratch.client);
		await p.removed("trash");
		await age();
		// The Epic of the Phase deleted before the project has its own group.
		await q(
			"UPDATE cards SET deleted_at = now() - interval '31 days' WHERE item_type = 'epic' AND deleted_at IS NOT NULL",
		);
		await purge();
		const before = await everything();
		expect(holding(before, "Secret")).toEqual([]);
		expect(await purge()).toMatchObject({ purged: 0, projectsPurged: 0 });
		await applySchema(scratch.client);
		expect(await everything()).toEqual(before);
	});

	it("leaves the kept Tasks and every other project alone", async () => {
		const f = await secretProject({ own: false });
		const other = await h.insertProject("Other");
		await q(
			"INSERT INTO tracker_phases (project_id, name, position) VALUES ($1, 'Other phase', 1)",
			[other],
		);
		await ok(
			h.patch(`/tracker/projects/${other}`, {
				name: "Other site",
				version: await versionOf("tracker_projects", other),
			}),
		);
		const young = await h.insertProject("Young");
		await p.removed("trash", young);
		await age(young, "29 days 23 hours");
		await p.removed("keep");
		await age();
		const cards = () =>
			q("SELECT * FROM cards WHERE id = ANY($1) ORDER BY id", [
				[f.board.id, f.loose.id, f.finished.id, f.sub.id],
			]);
		const others = async () => ({
			cards: await cards(),
			other: await p.projectRows(other),
			young: await p.projectRows(young),
			events: await q(
				"SELECT * FROM card_events WHERE payload->>'projectId' = ANY($1) ORDER BY id",
				[[String(other), String(young)]],
			),
		});
		const before = await others();
		expect(before.cards.every((card) => card.deleted_at === null)).toBe(true);
		expect(await purge()).toMatchObject({ projectsPurged: 1 });
		expect(await others()).toEqual(before);
	});

	it("takes a project deleted before Trash knew projects", async () => {
		await secretProject({ own: false });
		await p.removed("keep");
		await age();
		await q("UPDATE tracker_projects SET delete_group = NULL WHERE id = $1", [
			h.project,
		]);
		expect((await dryRun()).projects).toMatchObject({ due: 1, neverListed: 1 });
		await purge();
		expect(holding(await everything(), "Secret")).toEqual([]);
	});

	it("takes a project whose baseline has no phases", async () => {
		await ok(
			h.post(`/tracker/projects/${h.project}/baselines`, { name: "Empty" }),
		);
		await p.removed("trash");
		await age();
		expect(await purge()).toMatchObject({
			projectsPurged: 1,
			projectsFailed: false,
		});
	});

	it("leaves a baseline closed to every other change of a phase name", async () => {
		await secretProject();
		await expect(
			q(
				`UPDATE tracker_baselines SET snapshot = jsonb_set(snapshot,
					'{phases,0,name}', '"Deleted phase"') WHERE project_id = $1`,
				[h.project],
			),
		).rejects.toThrow(/cannot change/);
	});
});

run("when a project is purged", () => {
	it("waits until no card of its group has content left", async () => {
		const f = await secretProject();
		await p.removed("trash");
		await age();
		const holder = await pool.connect();
		try {
			await holder.query("BEGIN");
			await holder.query("SELECT 1 FROM cards WHERE id = $1 FOR UPDATE", [
				f.board.id,
			]);
			expect(await purge()).toMatchObject({ projectsPurged: 0 });
			expect((await projectRow()).name).toBe("Secret site 2");
		} finally {
			await holder.query("ROLLBACK");
			holder.release();
		}
		expect(await purge()).toMatchObject({ purged: 1, projectsPurged: 1 });
	});

	it("is left to the next run when this one stops before it", async () => {
		await secretProject();
		await p.removed("trash");
		await age();
		// Each run stops at a later point than the one before.
		let runs = 0;
		while ((await projectRow()).purged_at === null) {
			expect(runs, "it should end").toBeLessThan(50);
			const left = runs++;
			let asked = 0;
			await purgeTrash({
				acceptMissing: true,
				shouldStop: () => asked++ >= left,
			});
			const [{ n }] = await q(
				"SELECT count(*)::int AS n FROM cards WHERE deleted_at IS NOT NULL AND purged_at IS NULL",
			);
			if (n > 0) expect((await projectRow()).name).toBe("Secret site 2");
		}
		expect(runs).toBeGreaterThan(2);
		await purge();
		expect(holding(await everything(), "Secret")).toEqual([]);
	});

	it("reports a failure without losing the counts of the cards", async () => {
		const f = await secretProject();
		await p.removed("trash");
		await age();
		const error = vi.spyOn(logger, "error").mockImplementation(() => undefined);
		const holder = await pool.connect();
		try {
			await holder.query("BEGIN");
			await holder.query(
				"SELECT 1 FROM tracker_phases WHERE id = $1 FOR UPDATE",
				[f.phase],
			);
			const result = await purge();
			expect(result).toMatchObject({ projectsPurged: 0, projectsFailed: true });
			expect(result.purged).toBeGreaterThan(0);
		} finally {
			await holder.query("ROLLBACK");
			holder.release();
		}
		expect(error).toHaveBeenCalledWith(
			{ code: "55P03" },
			"trash purge: projects failed",
		);
		expect((await projectRow()).name).toBe("Secret site 2");
		expect(await purge()).toMatchObject({ projectsPurged: 1 });
	});

	it("counts no project on a dry run that would stop", async () => {
		await secretProject();
		await p.removed("trash");
		await age();
		await folder.remove();
		expect(await dryRun()).toMatchObject({
			folder: "folder_unavailable",
			projects: { due: 0, phases: 0 },
		});
	});

	it("does nothing while the purge is off", async () => {
		await secretProject();
		await p.removed("trash");
		await age();
		const before = await everything();
		const job = startTrashPurge({});
		await job.settled();
		await job.stop();
		await dryRun();
		expect(await everything()).toEqual(before);
	});
});

run("a restore after the purge", () => {
	const restore = () =>
		h.post(`/trash/projects/${h.project}/restore`, {}) as Promise<any>;
	const gone = "This project was deleted permanently and cannot be restored.";

	it("is refused, and the project is in no list", async () => {
		const f = await secretProject();
		await p.removed("trash");
		await age();
		await purge();
		const res = await restore();
		expect([res.status, res.body.error]).toEqual([404, gone]);
		expect((await ok(h.get("/trash"))).projects).toEqual([]);
		expect((await stored(f.board.id)).title).toBe("Deleted item");
	});

	it("is refused when the purge commits first", async () => {
		await p.removed("trash");
		await age(h.project, "29 days");
		const res = await during(
			[
				[
					"UPDATE tracker_projects SET purged_at = now(), name = 'Deleted project' WHERE id = $1",
					[h.project],
				],
			],
			restore,
		);
		expect([res.status, res.body.error]).toEqual([404, gone]);
	});

	it("is not disturbed while it holds the project", async () => {
		await p.removed("trash");
		await age();
		const holder = await pool.connect();
		try {
			await holder.query("BEGIN");
			await holder.query(
				"SELECT 1 FROM tracker_projects WHERE id = $1 FOR UPDATE",
				[h.project],
			);
			expect(await purge()).toMatchObject({ projectsPurged: 0 });
		} finally {
			await holder.query("ROLLBACK");
			holder.release();
		}
	});
});
