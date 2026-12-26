// #557: a member deletes an Epic, Task or Subtask and says what happens to the
// work under it.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-delete.integration.test.ts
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

import { dropCollabWorkspaces } from "../../db/collab-fixture.test-support.js";
import { pool } from "../../db/pool.js";
import { createProjectMoveHarness } from "./project-move-harness.test-support.js";
import {
	createReopeningChecks,
	createSubtaskHarness,
	during,
	q,
} from "./subtask-harness.test-support.js";

const BASE = 55710;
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

type Ref = { id: number; key: string; version: number };
type Group = { title: string; rows: string[] };

const send = async (item: Ref, body: object = {}) =>
	h.post(`/tracker/items/${item.key}/delete`, {
		version: (await h.stored(item.id)).version,
		...body,
	});

/** A 409 that wrote and published nothing. */
async function refused(
	item: Ref,
	body: object,
	expected: object,
	status = 409,
) {
	const before = await m.everything();
	mockPublishEvent.mockClear();
	const res = await send(item, body);
	expect(res.body).toMatchObject(expected);
	expect(res.status).toBe(status);
	expect(await m.everything()).toEqual(before);
	expect(mockPublishEvent).not.toHaveBeenCalled();
	return res.body;
}

const preview = async (item: Ref, body: object) =>
	(await refused(item, body, { code: "deletion" })).deletion as {
		token: string;
		groups: Group[];
	};

async function remove(item: Ref, body: object = {}) {
	const res = await send(item, body);
	expect(res.body).toMatchObject({ deleted: { key: item.key } });
	expect(res.status).toBe(200);
	return res;
}

/** Previews the choice, then confirms it. */
async function confirmed(item: Ref, body: object) {
	const shown = await preview(item, body);
	await remove(item, { ...body, confirm: shown.token });
	return shown;
}

async function row(id: number) {
	const [found] = await q("SELECT * FROM cards WHERE id = $1", [id]);
	return found;
}
const gone = async (...ids: number[]) => {
	for (const id of ids) expect((await row(id)).deleted_at).not.toBeNull();
};
const groupsOf = async (...ids: number[]) =>
	new Set((await Promise.all(ids.map(row))).map((found) => found.delete_group));

async function tree() {
	const epic = await h.epic();
	const task = await h.task("Task", { projectId: h.project, epicId: epic.id });
	const sub = await h.subtask(task.key, "Sub");
	return { epic, task, sub };
}

describe.skipIf(!process.env.RUN_INTEGRATION)("delete with choices", () => {
	it("deletes an item with nothing under it at once, an Epic too", async () => {
		const task = await h.task();
		const epic = await h.epic();
		await remove(task);
		await remove(epic);
		await gone(task.id, epic.id);
		expect((await h.events(epic.id)).at(-1)).toMatchObject({
			event_type: "tracker_epic_deleted",
		});
		expect((await groupsOf(task.id, epic.id)).size).toBe(2);
	});

	it("asks with counts and destinations when work is under it", async () => {
		const { epic, task } = await tree();
		const other = await h.task("Other");
		const next = await h.epic("Next");
		const ofTask = await refused(task, {}, { code: "deletion_choices" });
		expect(ofTask.counts).toEqual({ tasks: 0, subtasks: 1 });
		expect(ofTask.destinations.map((d: Ref) => d.id)).toEqual([other.id]);
		const ofEpic = await refused(epic, {}, { code: "deletion_choices" });
		expect(ofEpic.counts).toEqual({ tasks: 1, subtasks: 1 });
		expect(ofEpic.destinations.map((d: Ref) => d.id)).toEqual([next.id]);
	});

	it("keeps the Subtasks of a deleted Task as Tasks", async () => {
		const { epic, task, sub } = await tree();
		const shown = await confirmed(task, { children: "keep" });
		expect(shown.groups.map((g) => g.title)).toContain(
			"Subtasks that become Tasks",
		);
		await gone(task.id);
		expect(await row(sub.id)).toMatchObject({
			item_type: "task",
			parent_id: null,
			epic_id: epic.id,
			project_id: h.project,
			deleted_at: null,
			delete_group: null,
		});
	});

	it("moves the Subtasks to another Task", async () => {
		const { task, sub } = await tree();
		const other = await h.task("Other");
		await confirmed(task, { children: "move", moveToId: other.id });
		await gone(task.id);
		expect(await row(sub.id)).toMatchObject({
			parent_id: other.id,
			deleted_at: null,
		});
		expect((await h.events(sub.id)).at(-1).payload.changed).toEqual(["parent"]);
	});

	it("deletes a Task with its Subtasks as one group", async () => {
		const { task, sub } = await tree();
		const earlier = await h.subtask(task.key, "Earlier");
		await remove(earlier);
		await confirmed(task, { children: "delete" });
		await gone(task.id, sub.id, earlier.id);
		expect((await groupsOf(task.id, sub.id)).size).toBe(1);
		expect((await groupsOf(task.id, earlier.id)).size).toBe(2);
	});

	it("keeps, moves or deletes the work of an Epic", async () => {
		const kept = await tree();
		await confirmed(kept.epic, { children: "keep" });
		expect(await row(kept.task.id)).toMatchObject({
			epic_id: null,
			deleted_at: null,
		});
		expect((await row(kept.sub.id)).deleted_at).toBeNull();

		const moved = await tree();
		const next = await h.epic("Next");
		await confirmed(moved.epic, { children: "move", moveToId: next.id });
		expect((await row(moved.task.id)).epic_id).toBe(next.id);

		const all = await tree();
		await confirmed(all.epic, { children: "delete" });
		await gone(all.epic.id, all.task.id, all.sub.id);
		expect((await groupsOf(all.epic.id, all.task.id, all.sub.id)).size).toBe(1);
	});

	it("lets a member with the plain member role delete an Epic", async () => {
		const epic = await h.epic();
		const member = { id: BASE + 9, username: "plain", displayName: "Plain" };
		await m.addMember(member);
		Object.assign(currentUser, member);
		await remove(epic);
		await gone(epic.id);
	});

	it("names the member on a running sprint's removal", async () => {
		const sprint = await m.sprint("Now", "running");
		// Without a Subtask: its own entry would name the member for both.
		const task = await h.task("Alone");
		await m.putInSprint(task.id, sprint);
		mockPublishEvent.mockClear();
		await remove(task);
		for (const event of [
			{ type: "card.deleted", cardId: task.id },
			{ type: "tracker.project.updated" },
		]) {
			expect(mockPublishEvent).toHaveBeenCalledWith(
				h.fx.workspaceId,
				expect.objectContaining(event),
			);
		}
		const rows = await q(
			"SELECT actor_id FROM tracker_sprint_events WHERE card_id = $1 AND kind = 'removed'",
			[task.id],
		);
		expect(rows).toEqual([{ actor_id: h.fx.member.id }]);
	});

	it("reopens completed work only after a confirmation", async () => {
		const { task, sub } = await tree();
		const done = await h.task("Done");
		await h.setSlot(done.id, "done");
		const body = { children: "move", moveToId: done.id };
		const { token } = await preview(task, body);
		const version = (await h.stored(task.id)).version;
		await r.asks(
			() =>
				h.post(`/tracker/items/${task.key}/delete`, {
					version,
					...body,
					confirm: token,
				}),
			[{ id: done.id, key: done.key, title: "Done", type: "task" }],
		);
		await remove(task, {
			...body,
			confirm: token,
			reopenAncestors: await r.refs(done),
		});
		expect(await r.slotOf(done.id)).not.toBe("done");
		expect((await row(sub.id)).parent_id).toBe(done.id);
	});
});

describe.skipIf(!process.env.RUN_INTEGRATION)("refused deletions", () => {
	it("asks again for a stale token, also when the children are gone", async () => {
		const { task, sub } = await tree();
		const { token } = await preview(task, { children: "delete" });
		await h.subtask(task.key, "Added");
		await refused(
			task,
			{ children: "delete", confirm: token },
			{
				code: "deletion",
			},
		);
		const other = await h.task("Other");
		for (const found of await h.listSubtasks(task.key)) await remove(found);
		await gone(sub.id);
		const stale = { children: "move", moveToId: other.id, confirm: token };
		const fresh = await refused(task, stale, { code: "deletion" });
		await remove(task, { ...stale, confirm: fresh.deletion.token });
	});

	it("refuses a stale version, a non-member and a wrong destination", async () => {
		const { epic, task } = await tree();
		const elsewhere = await h.task("Elsewhere", {
			projectId: await h.insertProject("Other"),
		});
		const deleted = await h.task("Deleted");
		await remove(deleted);
		await refused(task, { version: 99 }, { code: "version_conflict" });
		const move = (moveToId: number) => ({ children: "move", moveToId });
		for (const id of [task.id, epic.id, elsewhere.id, deleted.id]) {
			await refused(task, move(id), {}, 400);
		}
		await refused(task, { children: "move" }, {}, 400);
		await refused(task, { moveToId: elsewhere.id }, {}, 400);
		await refused(epic, move(task.id), {}, 400);
		Object.assign(currentUser, h.fx.outsider);
		// The workspace does not show itself to a non-member.
		await refused(task, { children: "delete" }, {}, 404);
	});

	it("does not delete an agent board's card along with an Epic", async () => {
		const { epic, task } = await tree();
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
		const [other] = await q(
			`INSERT INTO cards (workspace_id, column_id, title, position, status_id,
			   project_id, epic_id)
			 SELECT workspace_id, $2, 'Agent task', 1, status_id, project_id, epic_id
			 FROM cards WHERE id = $1 RETURNING id`,
			[task.id, column],
		);
		expect(other.id).toBeGreaterThan(0);
		await refused(epic, { children: "delete" }, { code: "agent_board" });
	});

	it("deletes once when two members do at the same time", async () => {
		const task = await h.task();
		const results = await Promise.all([send(task), send(task)]);
		expect(results.map((res) => res.status).sort()).toEqual([200, 404]);
		const entries = await q(
			`SELECT id FROM card_events
			 WHERE event_type = 'delete' AND payload->>'cardId' = $1`,
			[String(task.id)],
		);
		expect(entries).toHaveLength(1);
	});

	it("sees a Subtask that is being added to the Task", async () => {
		const task = await h.task();
		const version = (await h.stored(task.id)).version;
		const res = await during(
			[
				[
					`INSERT INTO cards (workspace_id, title, position, status_id,
					   item_type, parent_id, key_number)
					 SELECT workspace_id, 'Raced', 1, status_id, 'subtask', id, 9100
					 FROM cards WHERE id = $1`,
					[task.id],
				],
			],
			() => h.post(`/tracker/items/${task.key}/delete`, { version }),
			{ waits: false },
		);
		expect(res.body).toMatchObject({ code: "deletion_choices" });
		expect((await row(task.id)).deleted_at).toBeNull();
	});
});
