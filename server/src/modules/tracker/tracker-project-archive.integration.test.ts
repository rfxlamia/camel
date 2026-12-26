// #564: archiving a project and bringing it back, and what an archived project
// refuses.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-project-archive.integration.test.ts
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const { currentUser, mockPublishEvent } = vi.hoisted(() => ({
	currentUser: { id: 0, username: "", displayName: "" },
	mockPublishEvent: vi.fn(),
}));

vi.mock("../../db/redis.js", () => ({
	getRedisClient: vi.fn(),
	connectRedis: vi.fn(),
}));

vi.mock("../../realtime.js", () => ({
	publishEvent: mockPublishEvent,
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

import { readdir } from "node:fs/promises";
import { sql } from "kysely";
import request from "supertest";
import {
	dropCollabWorkspaces,
	insertCard,
} from "../../db/collab-fixture.test-support.js";
import { db } from "../../db/kysely.js";
import { pool } from "../../db/pool.js";
import { missingParts } from "../../lib/missing-estimates.js";
import {
	runDueDateReminders,
	runSprintReminders,
} from "../notifications/index.js";
import { createProjectLifecycleHarness } from "./project-lifecycle-harness.test-support.js";
import { createProjectMoveHarness } from "./project-move-harness.test-support.js";
import { useFolder } from "./purge-harness.test-support.js";
import {
	createSubtaskHarness,
	during,
	type Item,
	q,
} from "./subtask-harness.test-support.js";

const BASE = 55770;
const h = createSubtaskHarness(BASE, currentUser);
const m = createProjectMoveHarness(h, mockPublishEvent);
const p = createProjectLifecycleHarness(h, m);
const run = describe.skipIf(!process.env.RUN_INTEGRATION);

beforeEach(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await h.reset();
	mockPublishEvent.mockReset().mockResolvedValue(undefined);
});

afterAll(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await dropCollabWorkspaces(BASE);
	await pool.end();
});

const names = async (query = "") =>
	((await h.get(`/tracker/projects${query}`)).body as { name: string }[]).map(
		(project) => project.name,
	);
const version = async (item: { id: number }) =>
	(await h.stored(item.id)).version;
/** Without the start of each week, which counts back from the moment of asking. */
const history = async () => {
	const { weeks } = (await h.get("/metrics/history?weeks=6")).body;
	return weeks.map(
		({ weekStart: _, ...figures }: Record<string, unknown>) => figures,
	);
};

run("archive and bring back", () => {
	it.each([
		{ own: false },
		{ own: true },
	])("keeps every row of the project (own columns: $own)", async ({ own }) => {
		const { project } = await p.fullProject({ own });
		const before = await p.projectRows();
		const entries = await p.activity();
		mockPublishEvent.mockClear();

		const answer = await p.archived();
		expect(answer).toMatchObject({ archivedAt: expect.any(String) });
		expect(await p.projectRows()).toEqual(before);
		expect(await names()).toEqual([]);
		expect(await names("?archived=true")).toEqual(["Launch"]);
		expect(mockPublishEvent).toHaveBeenCalledExactlyOnceWith(
			h.fx.workspaceId,
			expect.objectContaining({ type: "tracker.project.archived" }),
		);

		const back = await p.unarchive();
		expect(back.status).toBe(200);
		expect(back.body).toMatchObject({ id: project, archivedAt: null });
		expect(await p.projectRows()).toEqual(before);
		expect(await names()).toEqual(["Launch"]);
		expect(await names("?archived=true")).toEqual([]);

		const now = await p.activity();
		expect(now.slice(0, entries.length)).toEqual(entries);
		expect(now.slice(entries.length)).toMatchObject([
			{
				event_type: "tracker_project_archived",
				actor_id: h.fx.member.id,
				payload: { projectId: project, name: "Launch" },
			},
			{ event_type: "tracker_project_unarchived" },
		]);
	});

	it("writes nothing the second time", async () => {
		await p.archived();
		const [rows, entries] = [await p.projectRows(), await p.activity()];
		expect((await p.archive()).status).toBe(200);
		expect(await p.activity()).toEqual(entries);
		expect(await p.projectRows()).toEqual(rows);
		await p.unarchive();
		const after = await p.activity();
		expect((await p.unarchive()).status).toBe(200);
		expect(await p.activity()).toEqual(after);
	});

	it("refuses to archive while a sprint runs", async () => {
		await m.sprint("Sprint 1", "running");
		const res = await p.archive();
		expect(res.status).toBe(409);
		expect(res.body).toEqual({
			error: "End the running sprint before archiving this project.",
			code: "sprint_running",
		});
		expect(await names()).toEqual(["Launch"]);
	});

	it.each([
		"member",
		"admin",
		"owner",
	])("lets a workspace %s do both", async (role) => {
		await p.setRole(role);
		expect((await p.archive()).status).toBe(200);
		expect((await p.unarchive()).status).toBe(200);
	});

	it("answers 404 to people outside, and for projects that are gone", async () => {
		Object.assign(currentUser, h.fx.outsider);
		expect((await p.archive()).status).toBe(404);
		const foreign = h.at(
			`/tracker/projects/${h.project}/archive`,
			h.fx.foreignWorkspaceId,
		);
		expect((await request(h.app).post(foreign).send({})).status).toBe(404);
		Object.assign(currentUser, h.fx.member);
		expect(await names()).toEqual(["Launch"]);
		await q("UPDATE tracker_projects SET deleted_at = now() WHERE id = $1", [
			h.project,
		]);
		expect((await p.archive()).status).toBe(404);
		expect((await p.unarchive()).status).toBe(404);
	});

	it.each([
		["archive", "tracker_project_archived"],
		["unarchive", "tracker_project_unarchived"],
	] as const)("changes nothing when %s fails half-way", async (step, event) => {
		const task = await h.task();
		if (step === "unarchive") await p.archived();
		const state = () =>
			q("SELECT * FROM tracker_projects WHERE id = $1", [h.project]);
		const [before, periods] = [await state(), await p.absences(task)];
		mockPublishEvent.mockClear();
		await m.failingEvent(event, async () => {
			expect((await p[step]()).status).toBe(500);
		});
		expect(await state()).toEqual(before);
		expect(await p.absences(task)).toEqual(periods);
		expect(mockPublishEvent).not.toHaveBeenCalled();
	});

	it("keeps the name reserved, and says so", async () => {
		await p.archived();
		await h.insertProject("Other");
		const [{ id, version: v }] = await q(
			"SELECT id, version FROM tracker_projects WHERE workspace_id = $1 AND name = 'Other'",
			[h.fx.workspaceId],
		);
		await p.setRole("owner");
		const taken = {
			error: "A project with this name already exists. It may be archived.",
			code: "name_taken",
		};
		const created = await h.post("/tracker/projects", { name: "launch" });
		expect(created.body).toEqual(taken);
		expect(created.status).toBe(409);
		const renamed = await h.patch(`/tracker/projects/${id}`, {
			name: "Launch",
			version: v,
		});
		expect(renamed.body).toEqual(taken);
		expect(renamed.status).toBe(409);
	});

	it("rejects an unknown list filter", async () => {
		expect((await h.get("/tracker/projects?archived=maybe")).status).toBe(400);
	});
});

run("an archived project refuses changes", () => {
	/** Expects 409 `project_archived` with every stored row as it was. */
	async function refused(send: () => Promise<request.Response>) {
		const [rows, entries] = [await p.projectRows(), await p.activity()];
		mockPublishEvent.mockClear();
		const res = await send();
		expect(res.body).toEqual({
			error: "This project is archived. Bring it back to change it.",
			code: "project_archived",
		});
		expect(res.status).toBe(409);
		expect(await p.projectRows()).toEqual(rows);
		expect(await p.activity()).toEqual(entries);
		expect(mockPublishEvent).not.toHaveBeenCalled();
	}
	const del = (path: string, body?: object) =>
		request(h.app).delete(h.at(path)).send(body);
	const put = (path: string, body: object) =>
		request(h.app).put(h.at(path)).send(body);

	it("to its Tasks and Subtasks", async () => {
		await p.setRole("owner");
		const f = await p.fullProject();
		const doing = await h.insertColumn("Doing");
		await p.archived();
		for (const item of [f.board, f.sub] as Item[]) {
			const v = await version(item);
			await refused(() =>
				h.patch(`/cards/${item.id}`, { title: "New", version: v }),
			);
			await refused(() =>
				h.post(`/cards/${item.id}/move`, {
					toColumnId: doing,
					index: 0,
					version: v,
				}),
			);
			await refused(() => del(`/cards/${item.id}`));
			await refused(() =>
				h.post(`/cards/${item.id}/comments`, { body: "Hello" }),
			);
			await refused(() =>
				h.post(`/cards/${item.id}/checklist`, { title: "Step", version: v }),
			);
		}
		const v = await version(f.board);
		await refused(() =>
			h.patch(`/cards/${f.board.id}`, { assigneeIds: [], version: v }),
		);
		await refused(() =>
			h.patch(`/cards/${f.board.id}`, { labelIds: [], version: v }),
		);
		const loose = await version(f.loose);
		await refused(() =>
			h.patch(`/work-items/${f.loose.key}`, { title: "New", version: loose }),
		);
		await refused(() =>
			h.patch(`/tracker/items/${f.loose.key}/sprint`, {
				sprintId: null,
				fromSprintId: f.planned,
				version: loose,
			}),
		);
		await refused(() => h.createSubtask(f.board.key));
		await refused(() =>
			h.post("/work-items", { title: "New", projectId: h.project }),
		);
		await refused(() =>
			put(`/tracker/items/${f.board.key}/estimate/people/${h.fx.member.id}`, {
				minutes: 30,
				from: 90,
			}),
		);
		await refused(() =>
			h.patch(`/tracker/epics/${f.epic.id}`, {
				title: "New",
				version: f.epic.version,
			}),
		);
		await refused(() =>
			h.post(`/tracker/projects/${h.project}/epics`, { title: "Another" }),
		);
	});

	it("to the order of its List", async () => {
		const [one, two] = [
			await h.unplacedTask("One", 9001),
			await h.unplacedTask("Two", 9002),
		];
		await q("UPDATE cards SET plan_position = id WHERE id = ANY($1)", [
			[one.id, two.id],
		]);
		await p.archived();
		await refused(() =>
			h.patch(`/tracker/items/${two.key}/position`, { afterKey: one.key }),
		);
	});

	it("to what the project itself holds", async () => {
		await p.setRole("owner");
		const f = await p.fullProject({ own: true });
		await p.archived();
		const at = `/tracker/projects/${h.project}`;
		const [{ version: v }] = await q(
			"SELECT version FROM tracker_projects WHERE id = $1",
			[h.project],
		);
		await refused(() => h.patch(at, { name: "Other", version: v }));
		await refused(() =>
			h.patch(`${at}/settings`, { defaultView: "list", version: v }),
		);
		await refused(() => h.post(`${at}/phases`, { name: "Build" }));
		await refused(() =>
			h.patch(`/tracker/phases/${f.design}`, { name: "Build", version: 1 }),
		);
		await refused(() => del(`/tracker/phases/${f.design}`));
		await refused(() => h.post(`${at}/sprints`, { name: "Sprint 3" }));
		await refused(() =>
			h.patch(`/tracker/sprints/${f.planned}`, { goal: "Ship", version: 1 }),
		);
		await refused(() =>
			h.post(`/tracker/sprints/${f.planned}/start`, { version: 1 }),
		);
		await refused(() =>
			h.post(`${at}/dependencies`, {
				predecessorId: f.finished.id,
				successorId: f.loose.id,
			}),
		);
		await refused(() => del(`${at}/dependencies/${f.board.id}/${f.loose.id}`));
		await refused(() => h.post(`${at}/baselines`, { name: "Plan B" }));
		await refused(() =>
			h.post("/columns", { title: "Extra", projectId: h.project }),
		);
		await refused(() => h.patch(`/columns/${f.columns[1]}`, { title: "New" }));
	});

	it("also where a route has an answer of its own for failures", async () => {
		const folder = await useFolder();
		try {
			const f = await p.fullProject();
			await p.archived();
			const files = () => readdir(folder.root, { recursive: true });
			const stored = await files();
			await refused(() =>
				h.post("/cards", {
					title: "New",
					columnId: h.fx.columnId,
					projectId: h.project,
				}),
			);
			// The smallest file that passes for a picture of one pixel.
			const png = Buffer.from(
				"89504e470d0a1a0a0000000d494844520000000100000001080200000000000000",
				"hex",
			);
			await refused(async () =>
				request(h.app)
					.post(h.at(`/cards/${f.board.id}/attachments`))
					.attach("thumbnail", png, "thumbnail.png")
					.attach("original", png, "original.png"),
			);
			expect(await files()).toEqual(stored);
			const [image] = await q(
				"SELECT id FROM attachments WHERE card_id = $1 LIMIT 1",
				[f.board.id],
			);
			await refused(() => del(`/cards/${f.board.id}/attachments/${image.id}`));
		} finally {
			await folder.remove();
		}
	});

	it("to a conversion, a deletion and the parts of the project", async () => {
		await p.setRole("owner");
		const f = await p.fullProject();
		await p.archived();
		const at = `/tracker/projects/${h.project}`;
		/** Answers the preview first, then the change itself. */
		async function confirmed(path: string, body: object) {
			const asked = await h.post(path, body);
			expect(asked.status, JSON.stringify(asked.body)).toBe(409);
			const { token } = asked.body.conversion ?? asked.body.deletion ?? {};
			if (!token) return asked;
			return h.post(path, { ...body, confirm: token });
		}
		await refused(async () =>
			confirmed(`/tracker/items/${f.loose.key}/convert`, {
				to: "epic",
				version: await version(f.loose),
			}),
		);
		await refused(async () =>
			confirmed(`/tracker/items/${f.loose.key}/delete`, {
				version: await version(f.loose),
			}),
		);
		await refused(() =>
			h.post(`/tracker/phases/${f.design}/complete`, {
				version: 1,
				reason: "Enough",
			}),
		);
		await refused(() =>
			h.post(`${at}/milestones`, {
				name: "Gamma",
				startDate: "2026-04-01",
				endDate: "2026-04-01",
			}),
		);
		await refused(() => h.post(`${at}/workflow`, {}));
	});

	it("to what else can be done with its Tasks and parts", async () => {
		await p.setRole("owner");
		const f = await p.fullProject({ own: true });
		const at = `/tracker/projects/${h.project}`;
		const [step] = await q(
			"SELECT id FROM card_checklist_items WHERE card_id = $1 LIMIT 1",
			[f.board.id],
		);
		const [milestone] = await q(
			"SELECT id FROM tracker_milestones WHERE project_id = $1",
			[h.project],
		);
		const mine = await h.task("Mine");
		await q(
			`INSERT INTO card_assignees (card_id, user_id)
			SELECT id, $2 FROM cards WHERE id = ANY($1) ON CONFLICT DO NOTHING`,
			[[f.loose.id, mine.id], h.fx.member.id],
		);
		await q(
			"UPDATE tracker_phases SET completed_on = '2026-03-01' WHERE id = $1",
			[f.design],
		);
		const back = await h.get(`${at}/workflow/return`);
		await p.archived();
		const board = `/cards/${f.board.id}/checklist/${step.id}`;
		await refused(async () =>
			h.patch(board, { done: true, version: await version(f.board) }),
		);
		await refused(async () => del(board, { version: await version(f.board) }));
		await refused(async () =>
			h.patch(`/tracker/items/${f.loose.key}`, {
				title: "New",
				version: await version(f.loose),
			}),
		);
		await refused(() => del(`/tracker/items/${f.loose.key}`));
		await refused(async () =>
			request(h.app).post(
				`/api/my-work/${h.fx.workspaceId}/tracker/${f.loose.key}/done`,
			),
		);
		await refused(async () =>
			request(h.app).post(
				`/api/my-work/${h.fx.workspaceId}/board/${mine.key}/done`,
			),
		);
		const estimate = `/tracker/items/${f.board.key}/estimate`;
		const { token } = (await h.get(estimate)).body;
		expect(token).toBeTruthy();
		await refused(() => h.post(`${estimate}/divide`, { minutes: 45, token }));
		await refused(() =>
			put(`${estimate}/source`, { source: "subtasks", token }),
		);
		await refused(() => del(`/tracker/sprints/${f.planned}`, { version: 1 }));
		await refused(() =>
			h.post(`/tracker/phases/${f.design}/reopen`, { version: 1 }),
		);
		await refused(() => del(`/tracker/milestones/${milestone.id}`));
		await refused(() => h.post(`${at}/milestones/convert`, {}));
		await refused(() => del(`${at}/managers/${h.fx.member.id}`));
		await q(
			`INSERT INTO workspace_members (workspace_id, user_id, role)
			VALUES ($1, $2, 'member') ON CONFLICT DO NOTHING`,
			[h.fx.workspaceId, h.fx.outsider.id],
		);
		await refused(() => put(`${at}/managers/${h.fx.outsider.id}`, {}));
		await refused(() =>
			del(`${at}/workflow`, {
				confirm: back.body.token,
				moveColumns: (back.body.columns?.rows ?? []).map(
					(row: { from: { id: number } }) => ({
						from: row.from.id,
						to: back.body.columns.destinations[0].id,
					}),
				),
			}),
		);
		// There is nobody to ask: archived Tasks miss no estimate.
		const rows = await p.projectRows();
		const asked = await h.post(
			`/tracker/sprints/${f.planned}/estimate-requests`,
			{
				userIds: [h.fx.member.id],
			},
		);
		expect(asked.status).toBe(400);
		expect(await p.projectRows()).toEqual(rows);
	});

	it("to work that would enter it", async () => {
		const other = await h.task("Loose end", {});
		const trashed = await h.task("Old idea");
		await m.set(trashed.id, "deleted_at", new Date());
		await p.archived();
		await refused(() =>
			h.patch(`/cards/${other.id}`, {
				projectId: h.project,
				version: other.version,
			}),
		);
		await refused(() => h.post(`/trash/${trashed.key}/restore`, {}));
	});

	it("but keeps working around it", async () => {
		const f = await p.fullProject();
		const other = await h.task("Next to it", {});
		await p.archived();
		// A respaced column, and a Task without a project.
		await m.set(f.board.id, "position", 5);
		expect(
			(
				await h.patch(`/cards/${other.id}`, {
					title: "Still works",
					version: other.version,
				})
			).status,
		).toBe(200);
		// A deleted Task without a project comes back.
		expect((await del(`/cards/${other.id}`)).status).toBe(204);
		expect((await h.post(`/trash/${other.key}/restore`, {})).status).toBe(200);
	});
});

run("archived projects and people who leave", () => {
	it("lets a member be removed and a user be deleted", async () => {
		const f = await p.fullProject({ own: true });
		const guest = {
			id: BASE * 10 + 7,
			username: `g${BASE}`,
			displayName: "Guest",
		};
		await m.addMember(guest);
		await q("INSERT INTO card_assignees (card_id, user_id) VALUES ($1, $2)", [
			f.board.id,
			guest.id,
		]);
		await q(
			"INSERT INTO card_time_estimates (card_id, user_id, minutes) VALUES ($1, $2, 5)",
			[f.board.id, guest.id],
		);
		await q(
			"INSERT INTO card_comments (card_id, workspace_id, author_id, body) VALUES ($1, $2, $3, 'Hi')",
			[f.board.id, h.fx.workspaceId, guest.id],
		);
		await q(
			"UPDATE columns SET is_signable = true, signable_assignee_id = $2 WHERE id = $1",
			[f.columns[1], guest.id],
		);
		await q(
			`INSERT INTO tracker_project_managers (project_id, workspace_id, user_id)
			 VALUES ($1, $2, $3)`,
			[h.project, h.fx.workspaceId, guest.id],
		);
		await p.setRole("owner");
		await p.archived();
		const gone = await request(h.app).delete(h.at(`/members/${guest.id}`));
		expect(gone.status).toBe(204);
		await q("DELETE FROM users WHERE id = $1", [guest.id]);
		expect(
			await q("SELECT 1 FROM card_assignees WHERE user_id = $1", [guest.id]),
		).toEqual([]);
	});

	it("goes with its workspace", async () => {
		await p.fullProject({ own: true });
		await p.archived();
		await dropCollabWorkspaces(BASE);
		expect(
			await q("SELECT 1 FROM tracker_projects WHERE id = $1", [h.project]),
		).toEqual([]);
	});
});

run("figures of an archived project", () => {
	it("leave current work and keep the past, also after it is back", async () => {
		const f = await p.fullProject();
		const now = async () => (await h.get("/metrics")).body;
		const [figures, past] = [await now(), await history()];
		expect(figures).toMatchObject({ wipCount: 1, throughput: 1 });

		await p.archived();
		expect(await now()).toMatchObject({ ...figures, wipCount: 0 });
		const archived = await history();
		expect(archived.slice(0, -1)).toEqual(past.slice(0, -1));
		expect(archived.at(-1).throughput).toBe(past.at(-1).throughput);
		expect(await p.absences(f.board)).toMatchObject([{ returned_at: null }]);
		expect(await p.absences(f.loose)).toEqual([]);

		await p.unarchive();
		expect(await now()).toEqual(figures);
		expect(await history()).toEqual(past);
	});

	it("keeps a completion that was made while the archive waited", async () => {
		const task = await h.task();
		await q("UPDATE cards SET started_at = now() WHERE id = $1", [task.id]);
		const res = await during(
			[["SELECT 1 FROM workspaces WHERE id = $1 FOR KEY SHARE", [BASE]]],
			() => p.archive(),
			{
				after: [
					[
						"UPDATE cards SET done_at = clock_timestamp() WHERE id = $1",
						[task.id],
					],
				],
			},
		);
		expect(res.status).toBe(200);
		expect((await h.get("/metrics")).body).toMatchObject({ throughput: 1 });
		await p.unarchive();
		expect((await h.get("/metrics")).body).toMatchObject({ throughput: 1 });
	});

	/** The rows as deleting and restoring a project will write them. */
	const project = (set: string) =>
		q(`UPDATE tracker_projects SET ${set} WHERE id = $1`, [h.project]);

	it("counts a Task again once it leaves a deleted, archived project", async () => {
		const task = await h.task();
		await p.archived();
		await project("deleted_at = now()");
		await m.set(task.id, "project_id", null);
		expect(await p.absences(task)).toMatchObject([
			{ returned_at: expect.any(Date) },
		]);
	});

	it("stays away while a project is restored into the archive", async () => {
		const task = await h.task();
		await p.archived();
		await project("deleted_at = now()");
		await m.set(task.id, "deleted_at", new Date());
		await m.set(task.id, "deleted_at", null);
		await project("deleted_at = NULL");
		expect(await p.absences(task)).toMatchObject([{ returned_at: null }]);
		await p.unarchive();
		expect(await p.absences(task)).toMatchObject([
			{ returned_at: expect.any(Date) },
		]);
	});

	it("leaves the period of a Task that is in Trash open", async () => {
		const trashed = await h.task();
		await m.set(trashed.id, "deleted_at", new Date());
		await p.archived();
		await p.unarchive();
		expect(await p.absences(trashed)).toMatchObject([{ returned_at: null }]);
	});

	it("records Tasks without a project as before", async () => {
		const id = await insertCard(h.fx.workspaceId, h.fx.columnId);
		await m.set(id, "deleted_at", new Date());
		await m.set(id, "deleted_at", null);
		expect(await p.absences({ id })).toMatchObject([
			{ returned_at: expect.any(Date) },
		]);
	});
});

run("reminders of an archived project", () => {
	it("stop, and those of other projects go on", async () => {
		const f = await p.fullProject();
		await q("DELETE FROM card_time_estimates WHERE card_id = $1", [f.board.id]);
		await q(
			"INSERT INTO card_assignees (card_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
			[f.sub.id, h.fx.member.id],
		);
		const missing = async () =>
			(
				await sql`SELECT 1 FROM ${missingParts} AS x WHERE x.workspace_id = ${h.fx.workspaceId}`.execute(
					db,
				)
			).rows.length;
		expect(await missing()).toBe(1);

		const other = await h.task("Elsewhere", {});
		await q("INSERT INTO card_assignees (card_id, user_id) VALUES ($1, $2)", [
			other.id,
			h.fx.member.id,
		]);
		// A zone where it is just past midnight, for the hour the reminder runs in.
		const offset = new Date().getUTCHours();
		await q(
			`INSERT INTO workspace_settings (workspace_id, timezone) VALUES ($1, $2)
			 ON CONFLICT (workspace_id) DO UPDATE SET timezone = $2`,
			[
				h.fx.workspaceId,
				offset <= 12 ? `Etc/GMT+${offset}` : `Etc/GMT-${24 - offset}`,
			],
		);
		await q(
			`UPDATE cards SET due_date = (now() AT TIME ZONE (
				SELECT timezone FROM workspace_settings WHERE workspace_id = $1))::date
			 WHERE id = ANY($2)`,
			[h.fx.workspaceId, [f.board.id, f.sub.id, other.id]],
		);
		await q(
			`UPDATE tracker_sprints SET start_date = (now() AT TIME ZONE (
				SELECT timezone FROM workspace_settings WHERE workspace_id = $1))::date
			 WHERE id = $2`,
			[h.fx.workspaceId, f.planned],
		);
		await p.archived();
		await runDueDateReminders();
		await runSprintReminders();
		expect(await missing()).toBe(0);
		expect(
			await q(
				"SELECT type, card_id FROM notifications WHERE workspace_id = $1 AND type LIKE '%reminder'",
				[h.fx.workspaceId],
			),
		).toEqual([{ type: "due_date_reminder", card_id: other.id }]);
	});
});
