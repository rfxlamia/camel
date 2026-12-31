// #564: a deleted project is one entry of Trash, and comes back with exactly what
// was deleted with it.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-project-restore.integration.test.ts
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

import request from "supertest";
import { dropCollabWorkspaces } from "../../db/collab-fixture.test-support.js";
import { pool } from "../../db/pool.js";
import { createProjectLifecycleHarness } from "./project-lifecycle-harness.test-support.js";
import { createProjectMoveHarness } from "./project-move-harness.test-support.js";
import {
	createSubtaskHarness,
	during,
	q,
} from "./subtask-harness.test-support.js";

const BASE = 55800;
const h = createSubtaskHarness(BASE, currentUser);
const m = createProjectMoveHarness(h, mockPublishEvent);
const p = createProjectLifecycleHarness(h, m);
const run = describe.skipIf(!process.env.RUN_INTEGRATION);

beforeEach(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await h.reset();
	await p.setRole("owner");
	mockPublishEvent.mockReset().mockResolvedValue(undefined);
});

afterAll(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await dropCollabWorkspaces(BASE);
	await pool.end();
});

const restore = (body: object = {}, id = h.project) =>
	h.post(`/trash/projects/${id}/restore`, body);
async function restored(body: object = {}, id = h.project) {
	const res = await restore(body, id);
	expect(res.status, JSON.stringify(res.body)).toBe(200);
	return res.body;
}
const trash = async () => (await h.get("/trash")).body;
const project = async (id = h.project) =>
	(await q("SELECT * FROM tracker_projects WHERE id = $1", [id]))[0];
/** Everything a refused restore must keep. */
const everything = async () => ({
	...(await m.everything()),
	...(await p.projectRows()),
	project: await project(),
});
async function keeps(
	send: () => PromiseLike<request.Response>,
	status: number,
	body: object,
) {
	const before = await everything();
	mockPublishEvent.mockClear();
	const res = await send();
	expect(res.body).toMatchObject(body);
	expect(res.status).toBe(status);
	expect(await everything()).toEqual(before);
	expect(mockPublishEvent).not.toHaveBeenCalled();
	return res.body;
}
/** As stored, without the version and time that every write changes. */
const rows = async () => {
	const all = await p.projectRows(h.project, {
		card: ["version", "updated_at"],
	});
	const phases = all.tracker_phases as { updated_at: Date }[];
	return {
		...all,
		tracker_phases: phases.map(({ updated_at: _, ...phase }) => phase),
	};
};
const age = (days: number) =>
	q(
		`UPDATE tracker_projects SET deleted_at = deleted_at - make_interval(days => $2)
		 WHERE id = $1`,
		[h.project, days],
	).then(() =>
		q(
			`UPDATE cards SET deleted_at = deleted_at - make_interval(days => $2)
			 WHERE delete_group = (SELECT delete_group FROM tracker_projects WHERE id = $1)`,
			[h.project, days],
		),
	);

run("a deleted project in Trash", () => {
	it("is one entry, with what was deleted with it", async () => {
		const f = await p.fullProject();
		const before = await h.task("Deleted before");
		await q("UPDATE cards SET deleted_at = now() WHERE id = $1", [before.id]);
		await p.removed("trash");
		const { projects, entries } = await trash();
		expect(projects).toEqual([
			{
				id: f.project,
				name: "Launch",
				icon: "rocket",
				archived: false,
				counts: { epics: 1, tasks: 3, subtasks: 1 },
				deletedAt: expect.any(String),
				deletedBy: h.fx.member.displayName,
			},
		]);
		expect(entries.map(({ id }: { id: number }) => id)).toEqual([before.id]);
	});

	it("does not list a project that was deleted before this existed", async () => {
		const epic = await h.epic();
		await q("UPDATE tracker_projects SET deleted_at = now() WHERE id = $1", [
			h.project,
		]);
		await q("UPDATE cards SET deleted_at = now() WHERE id = $1", [epic.id]);
		const { projects, entries } = await trash();
		expect(projects).toEqual([]);
		expect(entries).toMatchObject([{ id: epic.id }]);
		expect((await restore()).status).toBe(404);
		const alone = await h.post(`/trash/${epic.key}/restore`, {});
		expect(alone.body.code).toBe("epic_project_deleted");
	});

	it("keeps its items from coming back alone", async () => {
		const f = await p.fullProject();
		const early = await h.subtask(f.board.key, "Early");
		const old = await h.epic("Old");
		for (const { id } of [early, old])
			await q("UPDATE cards SET deleted_at = now() WHERE id = $1", [id]);
		await p.removed("trash");
		for (const { key } of [f.epic, f.board, f.sub, early, old])
			for (const group of [false, true])
				await keeps(() => h.post(`/trash/${key}/restore`, { group }), 409, {
					code: "project_deleted",
					error: 'Restore the project "Launch" from Trash first.',
				});
		await restored();
		for (const { key } of [early, old])
			expect((await h.post(`/trash/${key}/restore`, {})).status).toBe(200);
	});
});

run("restoring a project", () => {
	it.each([
		{ own: false, archive: false },
		{ own: true, archive: false },
		{ own: true, archive: true },
	])("brings back every row as it was (own columns: $own, archived: $archive)", async ({
		own,
		archive,
	}) => {
		const f = await p.fullProject({ own });
		const canceled = await h.task("Canceled");
		await h.setSlot(canceled.id, "canceled");
		if (own) await m.set(canceled.id, "column_id", f.columns[2]);
		const loose = await h.unplacedTask("Ranked", 9002);
		await m.set(loose.id, "sprint_position", 7);
		const old = await h.task("Old idea");
		await m.link(old, f.board);
		await q("UPDATE cards SET deleted_at = '2026-01-01' WHERE id = $1", [
			old.id,
		]);
		// A full column takes them back: they were in it before.
		await q("UPDATE columns SET wip_limit = 1 WHERE workspace_id = $1", [
			h.fx.workspaceId,
		]);
		await q(
			`INSERT INTO notifications (user_id, workspace_id, type, title, card_id)
			 VALUES ($1, $2, 'assigned', 'Yours', $3)`,
			[h.fx.member.id, h.fx.workspaceId, f.board.id],
		);
		if (archive) await p.archived();
		const before = await rows();
		const entries = await p.activity();
		await p.removed("trash");
		mockPublishEvent.mockClear();

		expect(await restored()).toMatchObject({
			project: { id: f.project, name: "Launch" },
			count: 7,
			notes: [],
		});

		expect(await rows()).toEqual(before);
		expect(await project()).toMatchObject({
			deleted_at: null,
			delete_group: null,
			archived_at: archive ? expect.any(Date) : null,
		});
		expect(
			await q("SELECT source_deleted FROM notifications WHERE card_id = $1", [
				f.board.id,
			]),
		).toEqual([{ source_deleted: false }]);
		expect((await trash()).projects).toEqual([]);
		const now = await p.activity();
		expect(now.slice(0, entries.length)).toEqual(entries);
		expect(now.at(-1)).toMatchObject({
			event_type: "tracker_project_restored",
			actor_id: h.fx.member.id,
			payload: { projectId: f.project, name: "Launch" },
		});
		const types = mockPublishEvent.mock.calls.map(([, { type }]) => type);
		expect(types[0]).toBe("tracker.project.restored");
		expect(types.filter((type) => type === "card.created")).toHaveLength(7);
	});

	it("does not take back the work that was kept", async () => {
		const f = await p.fullProject({ own: true });
		await p.removed("keep");
		const kept = async () =>
			q("SELECT * FROM cards WHERE id = ANY($1) ORDER BY id", [
				[f.board.id, f.loose.id, f.finished.id, f.sub.id],
			]);
		const before = await kept();
		expect(await restored()).toMatchObject({ count: 1 });
		expect(await kept()).toEqual(before);
		expect((await h.stored(f.epic.id)).deleted_at).toBeNull();
		const phases = await q(
			"SELECT deleted_at FROM tracker_phases WHERE project_id = $1",
			[f.project],
		);
		expect(phases).toEqual([{ deleted_at: null }]);
		expect(
			await q(
				"SELECT id FROM columns WHERE project_id = $1 AND retired_at IS NULL",
				[f.project],
			),
		).toHaveLength(3);
	});

	it.each([
		"keep",
		"trash",
	] as const)("works for a project without cards in Trash (%s)", async (work) => {
		const kept = work === "keep" ? await h.task() : null;
		await p.removed(work);
		expect(await restored()).toMatchObject({ count: 0 });
		expect(await project()).toMatchObject({ deleted_at: null });
		if (kept) expect((await h.stored(kept.id)).project_id).toBeNull();
	});

	it("leaves a phase alone that was deleted before", async () => {
		const [early, late] = [await m.phase("Early"), await m.phase("Late")];
		await q(
			"UPDATE tracker_phases SET deleted_at = '2026-01-01' WHERE id = $1",
			[early],
		);
		await p.removed("trash");
		await restored();
		expect(
			await q(
				"SELECT id FROM tracker_phases WHERE project_id = $1 AND deleted_at IS NULL",
				[h.project],
			),
		).toEqual([{ id: late }]);
	});

	it("asks for another name when somebody took it", async () => {
		await h.task();
		await p.removed("trash");
		const taken = await h.insertProject("LAUNCH");
		await keeps(() => restore(), 409, { code: "name_taken" });
		await keeps(() => restore({ name: "launch" }), 409, { code: "name_taken" });
		await keeps(() => restore({ name: "  " }), 400, {});
		await p.archived(taken);
		await keeps(() => restore(), 409, { code: "name_taken" });
		expect(await restored({ name: "Launch again" })).toMatchObject({
			project: { name: "Launch again" },
		});
		expect((await p.activity()).at(-1)).toMatchObject({
			payload: { name: "Launch again", fromName: "Launch" },
		});
	});

	it("shows first what cannot come back as it was", async () => {
		const doing = await h.insertColumn("Doing");
		const task = await h.task();
		await m.set(task.id, "column_id", doing);
		await h.setSlot(task.id, "in_progress");
		const next = await h.insertColumn("Next", { position: 3000 });
		await p.removed("trash");
		await q("UPDATE columns SET retired_at = now() WHERE id = $1", [doing]);
		const asked = await keeps(() => restore(), 409, {
			code: "restore",
			restore: {
				token: expect.any(String),
				groups: [{ title: "Changes", rows: ["Column: Next"] }],
			},
		});
		await keeps(() => restore({ confirm: "x" }), 409, { code: "restore" });
		await restored({ confirm: asked.restore.token });
		expect((await h.stored(task.id)).column_id).toBe(next);
	});

	it("stores nothing when a card has no place to go", async () => {
		const task = await h.task();
		await h.setSlot(task.id, "done");
		await p.removed("trash");
		await keeps(() => restore(), 409, { code: "no_done_column" });
	});

	it("gives a card of an archived project no assignee of a column", async () => {
		const doing = await h.insertColumn("Doing");
		const task = await h.task();
		await m.set(task.id, "column_id", doing);
		await h.setSlot(task.id, "in_progress");
		const next = await h.insertColumn("Next", { position: 3000 });
		await q(
			"UPDATE columns SET is_signable = true, signable_assignee_id = $2 WHERE id = $1",
			[next, h.fx.member.id],
		);
		await p.archived();
		await p.removed("trash");
		await q("UPDATE columns SET retired_at = now() WHERE id = $1", [doing]);
		const { body } = await restore();
		await restored({ confirm: body.restore.token });
		expect(
			await q("SELECT 1 FROM card_assignees WHERE card_id = $1", [task.id]),
		).toEqual([]);
		expect(await p.absences(task)).toMatchObject([{ returned_at: null }]);
	});

	it("is for every member, and nobody else", async () => {
		await h.task();
		await p.removed("trash");
		Object.assign(currentUser, h.fx.outsider);
		expect((await restore()).status).toBe(404);
		Object.assign(currentUser, h.fx.member);
		const foreign = h.at(
			`/trash/projects/${h.project}/restore`,
			h.fx.foreignWorkspaceId,
		);
		expect((await request(h.app).post(foreign).send({})).status).toBe(404);
		await p.setRole("member");
		expect((await restore()).status).toBe(200);
		expect((await restore()).status).toBe(404);
	});

	it("ends after 30 days, and once a part of it was purged", async () => {
		const task = await h.task();
		await h.task("Another");
		await p.removed("trash");
		await age(29);
		await q("UPDATE cards SET purged_at = now() WHERE id = $1", [task.id]);
		await keeps(() => restore(), 404, {
			error: "This project was deleted permanently and cannot be restored.",
		});
		await q("UPDATE cards SET purged_at = now() WHERE deleted_at IS NOT NULL");
		await keeps(() => restore(), 404, {});
		await q("UPDATE cards SET purged_at = NULL");
		await age(2);
		await keeps(() => restore(), 404, {});
		expect((await trash()).projects).toEqual([]);
	});

	it("happens once when two members ask", async () => {
		const f = await p.fullProject();
		await p.removed("trash");
		const answers = await Promise.all([restore(), restore()]);
		expect(answers.map(({ status }) => status).sort()).toEqual([200, 404]);
		expect((await h.stored(f.board.id)).deleted_at).toBeNull();
	});

	it("waits for somebody who writes the workspace", async () => {
		await h.task();
		await p.removed("trash");
		const res = await during(
			[
				[
					"SELECT 1 FROM workspaces WHERE id = $1 FOR UPDATE",
					[h.fx.workspaceId],
				],
			],
			() => restore(),
			{
				after: [
					[
						"INSERT INTO tracker_projects (workspace_id, name, position) VALUES ($1, 'Launch', 1)",
						[h.fx.workspaceId],
					],
				],
			},
		);
		expect(res.body.code).toBe("name_taken");
		expect(await project()).toMatchObject({ deleted_at: expect.any(Date) });
	});

	it("changes nothing when it fails at the end", async () => {
		await p.fullProject({ own: true });
		await p.removed("trash");
		await m.failingEvent("tracker_project_restored", () =>
			keeps(() => restore(), 500, {}),
		);
	});

	it("leaves past figures, sprint results and entries", async () => {
		const f = await p.fullProject();
		const past = async () => {
			const { weeks } = (await h.get("/metrics/history?weeks=6")).body;
			return weeks
				.map(({ weekStart: _, ...week }: { weekStart: string }) => week)
				.slice(0, -1);
		};
		const result = async () =>
			(await h.get(`/tracker/sprints/${f.closed}/history`)).body;
		const [figures, report] = [await past(), await result()];
		await p.removed("trash");
		await restored();
		expect(await past()).toEqual(figures);
		expect(await result()).toEqual(report);
	});
});

run("the order of what comes back", () => {
	const order = async (column: number) =>
		(
			await q(
				`SELECT title FROM cards WHERE column_id = $1 AND deleted_at IS NULL
				ORDER BY position`,
				[column],
			)
		).map((row) => row.title);

	it("stays when a new card took the place of one of them", async () => {
		const column = h.fx.columnId;
		const items = [await h.task("A"), await h.task("B"), await h.task("C")];
		// C sits between A and B, as after a drag.
		await m.set(items[0]!.id, "position", 1024);
		await m.set(items[1]!.id, "position", 2048);
		await m.set(items[2]!.id, "position", 1536);
		await p.removed("trash");
		const taker = await h.task("New", {});
		await m.set(taker.id, "position", 1024);
		await restored();
		expect(await order(column)).toEqual(["New", "A", "C", "B"]);
	});

	it("does not move a Subtask because of a Task", async () => {
		const task = await h.task("Task");
		const sub = await h.subtask(task.key, "Step");
		await m.set(task.id, "position", 1024);
		await m.set(sub.id, "column_id", h.fx.columnId);
		await m.set(sub.id, "position", 3000);
		await p.removed("trash");
		const taker = await h.task("New", {});
		await m.set(taker.id, "position", 1024);
		await restored();
		expect((await h.stored(sub.id)).position).toBe(3000);
	});

	it("keeps a free place when another card is moved in from a column that is gone", async () => {
		const gone = await h.insertColumn("Doing");
		const early = await h.task("Early");
		await m.set(early.id, "column_id", gone);
		await m.set(early.id, "position", 1);
		const place = await h.task("In place");
		await m.set(place.id, "position", 500);
		const other = await h.task("Other", {});
		await m.set(other.id, "position", 600);
		await p.removed("trash");
		await q("UPDATE columns SET retired_at = now() WHERE id = $1", [gone]);
		const asked = await restore();
		expect(asked.status).toBe(409);
		await restored({ confirm: asked.body.restore.token });
		expect((await h.stored(place.id)).position).toBe(500);
		expect(await order(h.fx.columnId)).toEqual(["In place", "Other", "Early"]);
	});
});

it.skipIf(!process.env.RUN_INTEGRATION)(
	"lists projects at one position in a fixed order",
	async () => {
		const [one, two] = [
			await h.insertProject("One"),
			await h.insertProject("Two"),
		];
		await q("UPDATE tracker_projects SET position = 5 WHERE id = ANY($1)", [
			[one, two],
		]);
		// The row written last would come last without a second key.
		await q("UPDATE tracker_projects SET version = version WHERE id = $1", [
			one,
		]);
		const ids = (await h.get("/tracker/projects")).body.map(
			(row: { id: number }) => row.id,
		);
		expect(ids.filter((id: number) => id === one || id === two)).toEqual([
			one,
			two,
		]);
	},
);
