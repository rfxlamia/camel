// #564: the two deletions of a project: its work stays in the workspace, or goes
// to Trash with it.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-project-delete-trash.integration.test.ts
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

import type request from "supertest";
import { dropCollabWorkspaces } from "../../db/collab-fixture.test-support.js";
import { pool } from "../../db/pool.js";
import { createProjectLifecycleHarness } from "./project-lifecycle-harness.test-support.js";
import { createProjectMoveHarness } from "./project-move-harness.test-support.js";
import {
	createSubtaskHarness,
	during,
	type Item,
	q,
} from "./subtask-harness.test-support.js";

const BASE = 55790;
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

const project = async (id = h.project) =>
	(await q("SELECT * FROM tracker_projects WHERE id = $1", [id]))[0];
/** Everything a refused deletion must keep. */
const everything = async () => ({
	...(await m.everything()),
	...(await p.projectRows()),
	project: await project(),
});

/** Expects this answer, with nothing stored or published. */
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
	return res;
}

/** Of the full project, one Task and the finished Task's link were in Trash. */
async function withOldTrash(options?: { own?: boolean }) {
	const f = await p.fullProject(options);
	const old = await h.task("Old idea");
	const older = await h.task("Older idea");
	await m.set(old.id, "epic_id", f.epic.id);
	await m.set(old.id, "phase_id", f.design);
	await m.link(old, older);
	await m.link(f.loose, old);
	for (const { id } of [old, older])
		await q("UPDATE cards SET deleted_at = '2026-01-01' WHERE id = $1", [id]);
	return { ...f, old, older };
}
const groupOf = async (item: { id: number }) =>
	(await q("SELECT delete_group FROM cards WHERE id = $1", [item.id]))[0]
		.delete_group;
const reported = async (sprint: number) =>
	(await h.get(`/tracker/sprints/${sprint}/history`)).body;

run("the preview of a deletion", () => {
	it("counts the work and says what the Tasks that stay lose", async () => {
		const f = await withOldTrash();
		await m.phase("Empty");
		await h.epic("Later");
		const answer = await p.deletion();
		expect(answer).toMatchObject({
			token: expect.any(String),
			archived: false,
			counts: { epics: 2, tasks: 3, subtasks: 1 },
		});
		expect(answer.trashBlocked).toBeUndefined();
		expect(answer.columns).toBeUndefined();
		expect(answer.losses).toEqual([
			{
				title: "Epics",
				rows: [
					`${f.epic.key} Checkout (3 Tasks)`,
					expect.stringMatching(/Later \(0 Tasks\)$/),
				],
			},
			{ title: "Phases", rows: ["Design (1 Task)", "Empty (0 Tasks)"] },
			{ title: "Sprints", rows: ["Sprint 1 (1 Task)", "Sprint 2 (2 Tasks)"] },
			{
				title: "Dependencies",
				rows: [
					`${f.board.key} Dark mode blocks ${f.loose.key} Palette`,
					`${f.loose.key} Palette blocks ${f.old.key} Old idea (in Trash)`,
				],
			},
			{
				title: "Estimates",
				rows: ["Tasks without a project do not show them"],
			},
		]);
	});

	it("says that the project is archived, and what keeps it out of Trash", async () => {
		const [board] = await q(
			"INSERT INTO agent_boards (workspace_id, user_id, original_intent) VALUES ($1, $2, 'x') RETURNING id",
			[h.fx.workspaceId, h.fx.member.id],
		);
		const [column] = await q(
			`INSERT INTO columns (title, position, workspace_id, board_id)
			 VALUES ('Queue', 1, $1, $2) RETURNING id`,
			[h.fx.workspaceId, board.id],
		);
		const task = await h.task("Automated");
		await m.set(task.id, "column_id", column.id);
		await p.archived();
		const answer = await p.deletion();
		expect(answer).toMatchObject({
			archived: true,
			trashBlocked: [`${task.key} Automated`],
		});
		await keeps(() => p.remove({ work: "trash", confirm: answer.token }), 409, {
			code: "agent_board",
		});
		await p.removed("keep");
		expect(await h.stored(task.id)).toMatchObject({
			project_id: null,
			column_id: column.id,
			deleted_at: null,
		});
	});
});

run("deleting a project with its work", () => {
	it.each([
		{ own: false, archive: false },
		{ own: true, archive: false },
		{ own: true, archive: true },
	])("takes exactly the live work (own columns: $own, archived: $archive)", async ({
		own,
		archive,
	}) => {
		const f = await withOldTrash({ own });
		const other = await h.task("Elsewhere", {});
		if (archive) await p.archived();
		const links = await m.links();
		const before = await p.projectRows();
		mockPublishEvent.mockClear();

		await p.removed("trash");

		const { delete_group: group, deleted_at: at } = await project();
		expect(group).toEqual(expect.any(String));
		expect(await project()).toMatchObject({
			archived_at: archive ? expect.any(Date) : null,
		});
		for (const item of [f.epic, f.board, f.loose, f.finished, f.sub]) {
			expect(await groupOf(item)).toBe(group);
			expect((await h.stored(item.id)).deleted_at).toEqual(at);
		}
		for (const item of [f.old, f.older])
			expect(await groupOf(item)).not.toBe(group);
		expect((await h.stored(other.id)).deleted_at).toBeNull();
		// What a restore needs is still there.
		expect(await m.stored(f.board.id)).toMatchObject({
			project_id: f.project,
			epic_id: f.epic.id,
			phase_id: f.design,
			left_sprint_id: f.planned,
			left_sprint_position: 2,
		});
		expect(await m.links()).toEqual(links);
		const after = await p.projectRows();
		for (const part of [
			"sprintLog",
			"tracker_sprints",
			"tracker_baselines",
			"card_comments",
			"attachments",
			"card_time_estimates",
		])
			expect(after[part], part).toEqual(before[part]);
		expect(
			await q(
				`SELECT col.id FROM columns AS col JOIN tracker_projects AS t
				 ON t.id = col.project_id AND t.deleted_at = col.retired_at
				 WHERE t.id = $1`,
				[f.project],
			),
		).toHaveLength(f.columns.length);
		const sent = mockPublishEvent.mock.calls.map(([, event]) => event);
		expect(sent.at(-1)).toMatchObject({ type: "tracker.project.deleted" });
		expect(
			sent.filter(({ type }) => type === "card.deleted").map((e) => e.cardId),
		).toEqual([f.sub.id, f.board.id, f.loose.id, f.finished.id]);
	});

	it("marks the notifications of its cards and records who did it", async () => {
		const task = await h.task();
		await q(
			`INSERT INTO notifications (user_id, workspace_id, type, title, card_id)
			 VALUES ($1, $2, 'assigned', 'Yours', $3)`,
			[h.fx.member.id, h.fx.workspaceId, task.id],
		);
		await p.removed("trash");
		expect(
			await q("SELECT source_deleted FROM notifications WHERE card_id = $1", [
				task.id,
			]),
		).toEqual([{ source_deleted: true }]);
		const entries = await p.activity();
		expect(entries.at(-1)).toMatchObject({
			event_type: "tracker_project_deleted",
			actor_id: h.fx.member.id,
			payload: { projectId: h.project, released: [], work: "trash" },
		});
	});
});

run("deleting a project and keeping its work", () => {
	it("releases the live Tasks and leaves those in Trash as they were", async () => {
		const f = await withOldTrash();
		const [oldRow, olderRow] = [
			await m.stored(f.old.id),
			await m.stored(f.older.id),
		];
		await p.removed("keep");
		const { delete_group: group } = await project();
		for (const item of [f.board, f.loose, f.finished] as Item[])
			expect(await m.stored(item.id)).toMatchObject({
				project_id: null,
				epic_id: null,
				phase_id: null,
				sprint_id: null,
				deleted_at: null,
			});
		expect((await m.stored(f.sub.id)).deleted_at).toBeNull();
		expect(await groupOf(f.epic)).toBe(group);
		expect(await m.stored(f.old.id)).toEqual(oldRow);
		expect(await m.stored(f.older.id)).toEqual(olderRow);
		expect(await m.links()).toEqual([[f.old.id, f.older.id]]);
	});

	it("lets a Task out of Trash go on without the link to one that stays", async () => {
		const f = await withOldTrash();
		await p.removed("keep");
		// The other end may come back to the project later, this one has left it.
		await q("UPDATE cards SET deleted_at = now() WHERE id = ANY($1)", [
			[f.old.id, f.older.id],
		]);
		await q(
			"UPDATE cards SET deleted_at = now() - interval '1 day' WHERE id = ANY($1)",
			[[f.old.id, f.older.id]],
		);
		const asked = await h.post(`/trash/${f.old.key}/restore`, {});
		const res = await h.post(`/trash/${f.old.key}/restore`, {
			confirm: asked.body.restore.token,
		});
		expect(res.status, JSON.stringify(res.body)).toBe(200);
		expect(await m.links()).toEqual([]);
	});

	it("brings the Tasks of an archived project back to current work", async () => {
		const task = await h.task();
		await p.archived();
		await p.removed("keep");
		expect(await p.absences(task)).toMatchObject([
			{ returned_at: expect.any(Date) },
		]);
		expect(await m.stored(task.id)).toMatchObject({ project_id: null });
	});

	it("is what a request without a choice means, never Trash", async () => {
		const task = await h.task();
		expect((await p.remove({})).status).toBe(204);
		expect((await h.stored(task.id)).deleted_at).toBeNull();
		expect(await project()).toMatchObject({
			deleted_at: expect.any(Date),
			delete_group: expect.any(String),
		});
	});
});

run("both deletions", () => {
	it.each([
		"keep",
		"trash",
	] as const)("%s: need the current preview", async (work) => {
		const f = await p.fullProject();
		await keeps(() => p.remove({ work }), 409, {
			code: "project_delete",
			counts: { epics: 1, tasks: 3, subtasks: 1 },
			token: expect.any(String),
		});
		const { token } = await p.deletion();
		const added = await h.task("Added meanwhile");
		await keeps(() => p.remove({ work, confirm: token }), 409, {
			code: "project_delete",
			counts: { tasks: 4 },
		});
		await m.set(added.id, "epic_id", f.epic.id);
		await keeps(() => p.remove({ work, confirm: "x" }), 409, {
			code: "project_delete",
		});
		// Without a choice a token has to fit too.
		await keeps(() => p.remove({ confirm: token }), 409, {
			code: "project_delete",
		});
		await keeps(() => p.remove({ work: "both", confirm: token }), 400, {});
	});

	it.each([
		"keep",
		"trash",
	] as const)("%s: wait for a running sprint to end", async (work) => {
		await h.task();
		await m.sprint("Sprint 1", "running");
		const { token } = await p.deletion();
		await keeps(() => p.remove({ work, confirm: token }), 409, {
			error: "End the running sprint before deleting this project.",
			code: "sprint_running",
		});
	});

	it.each([
		"keep",
		"trash",
	] as const)("%s: only for Owners and Admins", async (work) => {
		await h.task();
		const { token } = await p.deletion();
		await p.setRole("member");
		await keeps(() => p.remove({ work, confirm: token }), 403, {});
		Object.assign(currentUser, h.fx.outsider);
		const before = await q("SELECT * FROM cards ORDER BY id");
		expect((await p.remove({ work, confirm: token })).status).toBe(404);
		expect(await q("SELECT * FROM cards ORDER BY id")).toEqual(before);
		Object.assign(currentUser, h.fx.member);
		await p.setRole("admin");
		expect((await p.remove({ work, confirm: token })).status).toBe(204);
	});

	it.each([
		"keep",
		"trash",
	] as const)("%s: change nothing when they fail at the end", async (work) => {
		await withOldTrash({ own: true });
		const { token } = await p.deletion();
		await m.failingEvent("tracker_project_deleted", () =>
			keeps(() => p.remove({ work, confirm: token }), 500, {}),
		);
	});

	it.each([
		"keep",
		"trash",
	] as const)("%s: leave past figures, results and entries", async (work) => {
		const f = await p.fullProject();
		const past = async () => {
			const { weeks } = (await h.get("/metrics/history?weeks=6")).body;
			return weeks
				.map(
					({ weekStart: _, ...week }: object & { weekStart: string }) => week,
				)
				.slice(0, -1);
		};
		const [figures, entries, log] = [
			await past(),
			await p.activity(),
			(await p.projectRows()).sprintLog,
		];
		const result = await reported(f.closed);
		await p.removed(work);
		expect(await past()).toEqual(figures);
		expect((await p.activity()).slice(0, entries.length)).toEqual(entries);
		expect((await p.projectRows()).sprintLog).toEqual(log);
		await q("UPDATE tracker_projects SET deleted_at = NULL WHERE id = $1", [
			f.project,
		]);
		expect(await reported(f.closed)).toEqual(result);
	});

	it("trash: says so when somebody holds one of the cards", async () => {
		const task = await h.task();
		const { token } = await p.deletion();
		const holder = await pool.connect();
		try {
			await holder.query("BEGIN");
			await holder.query("SELECT 1 FROM cards WHERE id = $1 FOR UPDATE", [
				task.id,
			]);
			const answer = await p.remove({ work: "trash", confirm: token });
			expect([answer.status, answer.body.code]).toEqual([409, "tasks_busy"]);
		} finally {
			await holder.query("ROLLBACK");
			holder.release();
		}
		expect((await h.stored(task.id)).deleted_at).toBeNull();
	});
});
