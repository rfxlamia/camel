// #557: a member restores one item from Trash.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-restore.integration.test.ts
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
import { createProjectMoveHarness } from "./project-move-harness.test-support.js";
import {
	createReopeningChecks,
	createSubtaskHarness,
	q,
} from "./subtask-harness.test-support.js";

const BASE = 55730;
const h = createSubtaskHarness(BASE, currentUser);
const m = createProjectMoveHarness(h, mockPublishEvent);
const r = createReopeningChecks(h, mockPublishEvent);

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

type Ref = { id: number; key: string };
type Group = { title: string; rows: string[] };

async function remove(item: Ref, body: object = {}) {
	const send = async (extra: object) =>
		h.post(`/tracker/items/${item.key}/delete`, {
			version: (await h.stored(item.id)).version,
			...body,
			...extra,
		});
	let res = await send({});
	if (res.body.code === "deletion") {
		res = await send({ confirm: res.body.deletion.token });
	}
	expect(res.status).toBe(200);
}

const restore = (item: Ref, body: object = {}) =>
	h.post(`/trash/${item.key}/restore`, body);

async function restored(item: Ref, body: object = {}) {
	const res = await restore(item, body);
	expect(res.body, JSON.stringify(res.body)).toMatchObject({ count: 1 });
	expect(res.status).toBe(200);
	return h.stored(item.id);
}

/** The preview of a restore that asks first; nothing is written. */
async function preview(item: Ref) {
	const before = await h.snapshot();
	const res = await restore(item);
	expect(res.body.code).toBe("restore");
	expect(res.status).toBe(409);
	expect(await h.snapshot()).toEqual(before);
	const { token, groups } = res.body.restore as {
		token: string;
		groups: Group[];
	};
	const rows = Object.fromEntries(groups.map((g) => [g.title, g.rows]));
	return { token, rows };
}

const sprintEvents = () =>
	q(
		`SELECT e.sprint_id, e.card_id, e.kind FROM tracker_sprint_events AS e
		 JOIN cards AS c ON c.id = e.card_id WHERE c.workspace_id = $1 ORDER BY e.id`,
		[h.fx.workspaceId],
	);

const columnOf = async (id: number) => (await h.stored(id)).column_id!;

describe.skipIf(!process.env.RUN_INTEGRATION)(
	"POST /trash/:key/restore",
	() => {
		it("appends a restored card when another card took its position", async () => {
			await h.task("First");
			const last = await h.task("Last");
			const { column_id, position } = await h.stored(last.id);
			await remove(last);
			const replacement = await h.task("Replacement");
			expect(await h.stored(replacement.id)).toMatchObject({
				column_id,
				position,
			});

			const after = await restored(last);
			expect(after.column_id).toBe(column_id);
			expect(after.position).toBeGreaterThan(position);
			expect(await h.stored(replacement.id)).toMatchObject({
				column_id,
				position,
			});
		});

		it("brings the same row back with its key and details, once", async () => {
			const task = await h.task("Task");
			await m.fill(task);
			const before = await h.stored(task.id);
			const kept = await m.details();
			await remove(task);
			mockPublishEvent.mockClear();

			const after = await restored(task);
			expect(after).toMatchObject({
				deleted_at: null,
				column_id: before.column_id,
				position: before.position,
				project_id: before.project_id,
				status_id: before.status_id,
			});
			const details = await m.details();
			for (const rows of Object.values(details)) {
				expect(rows.length).toBeGreaterThan(0);
			}
			expect(await h.stored(task.id)).toMatchObject({
				key_number: (before as { key_number?: number }).key_number,
				due_date: (before as { due_date?: unknown }).due_date,
				priority_id: (before as { priority_id?: number }).priority_id,
			});
			expect({ ...details, activity: [] }).toEqual({ ...kept, activity: [] });
			expect(details.activity.slice(0, kept.activity.length)).toEqual(
				kept.activity,
			);
			expect(details.activity.at(-1)).toMatchObject({
				event_type: "update",
				payload: { changed: ["restore"] },
			});
			expect((await h.item(task.key)).id).toBe(task.id);
			expect(mockPublishEvent).toHaveBeenCalledWith(
				h.fx.workspaceId,
				expect.objectContaining({ type: "card.created", cardId: task.id }),
			);
			await r.keeps(() => restore(task), 404, { error: "Not found" });
		});

		it("refuses what is not in this workspace's Trash", async () => {
			const live = await h.task("Live");
			const old = await h.task("Old");
			const agent = await h.task("Agent");
			for (const item of [old, agent]) await remove(item);
			await q(
				"UPDATE cards SET deleted_at = now() - interval '31 days' WHERE id = $1",
				[old.id],
			);
			const [board] = await q(
				`INSERT INTO agent_boards (workspace_id, user_id, original_intent)
			 VALUES ($1, $2, 'Agent') RETURNING id`,
				[h.fx.workspaceId, h.fx.member.id],
			);
			const column = await h.insertColumn("Agent column");
			await q("UPDATE columns SET board_id = $2 WHERE id = $1", [
				column,
				board.id,
			]);
			await q("UPDATE cards SET column_id = $2 WHERE id = $1", [
				agent.id,
				column,
			]);
			for (const item of [live, old, agent]) {
				await r.keeps(() => restore(item), 404, { error: "Not found" });
			}
			const task = await h.task("Task");
			await remove(task);
			Object.assign(currentUser, h.fx.outsider);
			const res = await request(h.app)
				.post(h.at(`/trash/${task.key}/restore`))
				.send({});
			expect(res.status).toBe(404);
			expect((await h.stored(task.id)).deleted_at).not.toBeNull();
		});

		it("restores a column-less item to the List", async () => {
			const loose = await h.unplacedTask("Loose");
			await remove(loose);
			mockPublishEvent.mockClear();
			expect(await restored(loose)).toMatchObject({
				deleted_at: null,
				column_id: null,
			});
			expect(mockPublishEvent).toHaveBeenCalledWith(
				h.fx.workspaceId,
				expect.objectContaining({
					type: "card.created",
					cardId: loose.id,
					payload: expect.objectContaining({ key: loose.key }),
				}),
			);
		});

		it("asks for the Task before its Subtask, and leaves earlier ones", async () => {
			const task = await h.task("Task");
			const early = await h.subtask(task.key, "Early");
			const sub = await h.subtask(task.key, "Sub");
			await remove(early);
			await remove(task, { children: "delete" });
			await r.keeps(() => restore(sub), 409, {
				code: "restore_task_first",
				error: `Restore ${task.key} first: this Subtask is under it.`,
			});
			await restored(task);
			expect((await h.stored(early.id)).deleted_at).not.toBeNull();
			expect((await h.stored(sub.id)).deleted_at).not.toBeNull();
			expect(await restored(sub)).toMatchObject({
				item_type: "subtask",
				parent_id: task.id,
			});
		});

		it("brings a Subtask whose Task is gone back as a Task", async () => {
			const epic = await h.epic("Epic");
			const task = await h.task("Task", {
				projectId: h.project,
				epicId: epic.id,
			});
			const sub = await h.subtask(task.key, "Sub");
			await remove(task, { children: "delete" });
			await q(
				"UPDATE cards SET deleted_at = now() - interval '31 days' WHERE id = $1",
				[task.id],
			);
			const weeks = () =>
				q("SELECT * FROM card_flow_absences WHERE card_id = $1", [sub.id]);
			const { token, rows } = await preview(sub);
			expect(rows.Changes).toEqual(["Comes back as a Task"]);
			expect(await restored(sub, { confirm: token })).toMatchObject({
				item_type: "task",
				parent_id: null,
				project_id: h.project,
				epic_id: epic.id,
			});
			// The time as a Subtask and in Trash does not count as a Task.
			expect((await weeks()).length).toBeGreaterThan(0);
		});

		it("asks to reopen the Done Epic such a Subtask would join", async () => {
			const epic = await h.epic("Epic");
			const task = await h.task("Task", {
				projectId: h.project,
				epicId: epic.id,
			});
			const sub = await h.subtask(task.key, "Sub");
			await remove(task, { children: "delete" });
			await q(
				"UPDATE cards SET deleted_at = now() - interval '31 days' WHERE id = $1",
				[task.id],
			);
			await h.setSlot(epic.id, "done");
			const { token } = await preview(sub);
			await r.asks(
				() => restore(sub, { confirm: token }),
				[{ id: epic.id, key: epic.key, title: "Epic", type: "epic" }],
			);
			await restored(sub, {
				confirm: token,
				reopenAncestors: await r.refs(epic),
			});
			expect(await r.slotOf(epic.id)).toBe("in_progress");
		});

		it("keeps a completion where it was and reopens a Done parent first", async () => {
			const finished = await h.insertColumn("Done", {
				isDone: true,
				position: 3000,
			});
			const task = await h.task("Task");
			const sub = await h.subtask(task.key, "Sub");
			await h.setSlot(sub.id, "done");
			await q(
				"UPDATE cards SET column_id = $2, done_at = '2026-01-05' WHERE id = $1",
				[sub.id, finished],
			);
			await remove(sub);
			await h.setSlot(task.id, "done");
			const { done_at } = await h.stored(sub.id);
			expect((await restored(sub)).done_at).toEqual(done_at);

			const open = await h.task("Open");
			const under = await h.subtask(open.key, "Under");
			await remove(under);
			await h.setSlot(open.id, "done");
			await r.asks(
				() => restore(under),
				[{ id: open.id, key: open.key, title: "Open", type: "task" }],
			);
			await restored(under, { reopenAncestors: await r.refs(open) });
			expect(await r.slotOf(open.id)).not.toBe("done");
		});

		it("says which project, phase and Epic do not come back", async () => {
			const other = await h.insertProject("Other");
			const epic = await h.epic("Old Epic");
			const phase = await m.phase("Beta");
			const task = await h.task("Task", {
				projectId: h.project,
				epicId: epic.id,
			});
			await q("UPDATE cards SET phase_id = $2 WHERE id = $1", [task.id, phase]);
			await remove(task);
			await remove(epic);
			await q("UPDATE tracker_phases SET deleted_at = now() WHERE id = $1", [
				phase,
			]);
			const lost = await preview(task);
			expect(lost.rows["Not brought back"]).toEqual([
				"Phase: Beta",
				`Epic: ${epic.key} Old Epic`,
			]);
			expect(await restored(task, { confirm: lost.token })).toMatchObject({
				phase_id: null,
				epic_id: null,
				project_id: h.project,
			});

			const moved = await h.task("Moved", { projectId: other });
			const gone = await h.epic("Gone", other);
			await remove(moved);
			await remove(gone);
			await q("UPDATE tracker_projects SET deleted_at = now() WHERE id = $1", [
				other,
			]);
			const { token, rows } = await preview(moved);
			expect(rows["Not brought back"]).toEqual(["Project: Other"]);
			expect(await restored(moved, { confirm: token })).toMatchObject({
				project_id: null,
			});
			await r.keeps(() => restore(gone), 409, { code: "epic_project_deleted" });
		});

		it("restores past a retired column and refuses a full one", async () => {
			const task = await h.task("Task");
			const own = await columnOf(task.id);
			await remove(task);
			const spare = await h.insertColumn("Spare backlog", {
				role: "backlog",
				position: 1,
			});
			await q("UPDATE columns SET retired_at = now() WHERE id = $1", [own]);
			await q("UPDATE columns SET wip_limit = 1 WHERE id = $1", [spare]);
			const filler = await h.task("Filler");
			expect(await columnOf(filler.id)).toBe(spare);
			await r.keeps(() => restore(task), 409, {
				code: "wip_limit_reached",
				error: "Spare backlog is at its WIP limit.",
			});
			await q("UPDATE columns SET wip_limit = 2 WHERE id = $1", [spare]);
			const { token, rows } = await preview(task);
			expect(rows.Changes).toEqual(["Column: Spare backlog"]);
			expect(await restored(task, { confirm: token })).toMatchObject({
				column_id: spare,
			});
		});

		it("asks again when what it showed has changed", async () => {
			const phase = await m.phase("Beta");
			const task = await h.task("Task");
			await q("UPDATE cards SET phase_id = $2 WHERE id = $1", [task.id, phase]);
			await remove(task);
			await q("UPDATE tracker_phases SET deleted_at = now() WHERE id = $1", [
				phase,
			]);
			const { token } = await preview(task);
			await q("UPDATE tracker_phases SET deleted_at = NULL WHERE id = $1", [
				phase,
			]);
			await r.keeps(() => restore(task, { confirm: token }), 409, {
				code: "restore",
			});
		});

		it("does not rejoin a sprint or change what sprints recorded", async () => {
			const sprint = await m.sprint("Now", "running");
			const task = await h.task("Task");
			await q(
				"UPDATE cards SET sprint_id = $2, sprint_position = 1 WHERE id = $1",
				[task.id, sprint],
			);
			await remove(task);
			const history = await sprintEvents();
			const { token, rows } = await preview(task);
			expect(rows["Not brought back"]).toEqual(["Sprint: Now (not rejoined)"]);
			await restored(task, { confirm: token });
			expect((await m.stored(task.id)).sprint_id).toBeNull();
			expect(await sprintEvents()).toEqual(history);
		});

		it("removes a dependency that would now close a cycle", async () => {
			const [a, b, c] = [
				await h.task("A"),
				await h.task("B"),
				await h.task("C"),
			];
			await m.link(a, b);
			await m.link(b, c);
			await remove(b);
			await m.link(c, a);
			const { token, rows } = await preview(b);
			expect(rows["Not brought back"]).toEqual([
				`Dependency: ${b.key} B no longer blocks ${c.key} C`,
			]);
			await restored(b, { confirm: token });
			expect(await m.links()).toEqual(
				[
					[a.id, b.id],
					[c.id, a.id],
				].sort((x, y) => x[0]! - y[0]!),
			);
		});

		it("restores once when two members ask together", async () => {
			const task = await h.task("Task");
			await remove(task);
			const answers = await Promise.all([restore(task), restore(task)]);
			expect(answers.map((res) => res.status).sort()).toEqual([200, 404]);
		});
	},
);
