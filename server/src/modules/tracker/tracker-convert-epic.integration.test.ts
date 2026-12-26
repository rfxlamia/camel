// #556: a member converts a Task into an Epic and an Epic into a Task.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-convert-epic.integration.test.ts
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
import { domainBus, EVENTS } from "../../events.js";
import { createProjectMoveHarness } from "./project-move-harness.test-support.js";
import {
	createSubtaskHarness,
	type Item,
	q,
} from "./subtask-harness.test-support.js";

const BASE = 3120; // Unused by the other collab-fixture suites.
const h = createSubtaskHarness(BASE, currentUser);
const m = createProjectMoveHarness(h, mockPublishEvent);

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

type Ref = { key: string; version: number };
type Group = { title: string; rows: string[] };

const send = (item: Ref, body: object) =>
	h.post(`/work-items/${item.key}/convert`, {
		version: item.version,
		...body,
	});

async function ask(item: Ref, body: object) {
	const before = await m.everything();
	const res = await send(item, body);
	expect(res.body).toMatchObject({ code: "conversion" });
	expect(await m.everything()).toEqual(before);
	return res.body.conversion as { token: string; groups: Group[] };
}

async function convert(item: Ref, body: object) {
	const preview = await ask(item, body);
	const res = await send(item, { ...body, confirm: preview.token });
	expect(res.body).toMatchObject({ converted: { key: item.key } });
	return preview;
}

const rows = (preview: { groups: Group[] }, title: string) =>
	preview.groups.find((group) => group.title === title)?.rows ?? [];

const stored = (id: number) =>
	q("SELECT * FROM cards WHERE id = $1", [id]).then((r) => r[0]);

const slotOf = async (statusId: number) =>
	(
		await q("SELECT slot FROM tracker_vocabularies WHERE id = $1", [statusId])
	)[0].slot as string;

const refused = async (
	item: Ref,
	body: object,
	status: number,
	match: object,
) => {
	const before = await m.everything();
	const res = await send(item, body);
	expect(res.body).toMatchObject(match);
	expect(res.status).toBe(status);
	expect(await m.everything()).toEqual(before);
};

const current = async (id: number): Promise<Ref> => {
	const row = await stored(id);
	return { key: `CW-${row.key_number}`, version: row.version };
};

const eventTypes = (id: number) =>
	h.events(id).then((events) => events.map((e) => e.event_type));

describe.skipIf(!process.env.RUN_INTEGRATION)("Task to Epic", () => {
	it("turns its Subtasks into Tasks of the Epic", async () => {
		const task = await h.task("Big");
		const other = await h.task("Blocker");
		const epic = await h.epic();
		const phase = await m.phase("Build");
		const sprint = await m.sprint("Sprint 1", "running");
		await q("UPDATE cards SET epic_id = $2, phase_id = $3 WHERE id = $1", [
			task.id,
			epic.id,
			phase,
		]);
		await m.putInSprint(task.id, sprint);
		await m.link(other, task);
		const sub = await h.subtask(task.key, "Part");
		const gone = await h.subtask(task.key, "Gone");
		await q("UPDATE cards SET deleted_at = now() WHERE id = $1", [gone.id]);
		const before = await stored(task.id);

		const preview = await convert(await h.item(task.key), { to: "epic" });

		expect(rows(preview, "Changes")).toContain("Epic state: Planned");
		expect(rows(preview, "It loses")).toEqual([
			`Epic: ${epic.key} Checkout`,
			"Phase: Build",
			"Sprint: Sprint 1",
			`Blocked by: ${other.key} Blocker`,
		]);
		expect(rows(preview, "Subtasks that become its Tasks")).toEqual([
			`${sub.key} Part`,
		]);
		expect(await stored(task.id)).toMatchObject({
			item_type: "epic",
			column_id: null,
			phase_id: null,
			epic_id: null,
			sprint_id: null,
			sprint_position: null,
			project_id: h.project,
			key_number: before.key_number,
			position: before.position,
		});
		expect(await stored(sub.id)).toMatchObject({
			item_type: "task",
			parent_id: null,
			epic_id: task.id,
			sprint_id: sprint,
			column_id: before.column_id,
		});
		expect(await stored(gone.id)).toMatchObject({
			item_type: "task",
			epic_id: task.id,
			sprint_id: null,
		});
		expect(await m.links()).toEqual([]);
		expect(await eventTypes(task.id)).toContain("tracker_epic_updated");
		expect(mockPublishEvent).toHaveBeenCalledWith(
			h.fx.workspaceId,
			expect.objectContaining({ type: "tracker.updated" }),
		);
	});

	it("needs a project and drops a No sprint order", async () => {
		const loose = await h.task("Loose", {});
		await refused(loose, { to: "epic" }, 400, {
			error: "Add this task to a project before turning it into an Epic.",
		});
		const task = await h.task("Ordered");
		await q("UPDATE cards SET sprint_position = 5 WHERE id = $1", [task.id]);
		await convert(task, { to: "epic" });
		expect((await stored(task.id)).sprint_position).toBeNull();
	});

	it("is Done only when a completed Task earns it", async () => {
		const empty = await h.task("Empty");
		await q("UPDATE cards SET done_at = now() WHERE id = $1", [empty.id]);
		await h.setSlot(empty.id, "done");
		const preview = await convert(empty, { to: "epic" });
		expect(rows(preview, "Changes")).toContain("Epic state: In Progress");
		const row = await stored(empty.id);
		expect(await slotOf(row.status_id)).toBe("in_progress");
		expect(row.done_at).toBeNull();

		const earned = await h.task("Earned");
		const sub = await h.subtask(earned.key);
		await h.setSlot(sub.id, "done");
		await h.setSlot(earned.id, "done");
		await q("UPDATE cards SET done_at = '2026-01-05' WHERE id = $1", [
			earned.id,
		]);
		await convert(earned, { to: "epic" });
		const done = await stored(earned.id);
		expect(await slotOf(done.status_id)).toBe("done");
		expect(done.done_at).not.toBeNull();

		const canceled = await h.task("Canceled");
		await h.setSlot(canceled.id, "canceled");
		await convert(canceled, { to: "epic" });
		expect(await slotOf((await stored(canceled.id)).status_id)).toBe(
			"canceled",
		);
	});
});

describe.skipIf(!process.env.RUN_INTEGRATION)("Epic to Task", () => {
	async function group() {
		const epic = await h.epic();
		const one = await h.task("One", { projectId: h.project, epicId: epic.id });
		const two = await h.task("Two", { projectId: h.project, epicId: epic.id });
		const phase = await m.phase("Build");
		await q("UPDATE cards SET phase_id = $2 WHERE id = $1", [one.id, phase]);
		await m.link(one, two);
		return { epic, one, two, phase };
	}

	it("lands in the first Backlog column and can detach its Tasks", async () => {
		const g = await group();
		await refused(g.epic, { to: "task" }, 409, { code: "epic_has_tasks" });
		const preview = await convert(g.epic, { to: "task", children: "detach" });
		expect(rows(preview, "Tasks that lose this Epic")).toEqual([
			`${g.one.key} One`,
			`${g.two.key} Two`,
		]);
		const card = await stored(g.epic.id);
		expect(card).toMatchObject({
			item_type: "task",
			column_id: h.fx.columnId,
			project_id: h.project,
			done_at: null,
		});
		expect(await stored(g.one.id)).toMatchObject({
			epic_id: null,
			phase_id: g.phase,
		});
		expect(await m.links()).toHaveLength(1);
		expect(await eventTypes(g.epic.id)).toContain("update");
		expect(mockPublishEvent).toHaveBeenCalledWith(
			h.fx.workspaceId,
			expect.objectContaining({
				type: "card.created",
				payload: { key: g.epic.key },
			}),
		);
	});

	it("can turn its Tasks into Subtasks, linked ones too", async () => {
		const g = await group();
		const sprint = await m.sprint("Sprint 1", "running");
		await m.putInSprint(g.two.id, sprint);
		const preview = await convert(g.epic, {
			to: "task",
			children: "subtasks",
		});
		expect(rows(preview, "Tasks that become its Subtasks")).toEqual([
			`${g.one.key} One`,
			`${g.two.key} Two`,
		]);
		expect(rows(preview, "They lose")).toContain(`${g.one.key} Phase: Build`);
		expect(rows(preview, "They lose")).toContain(
			`${g.two.key} Sprint: Sprint 1`,
		);
		for (const { id } of [g.one, g.two]) {
			expect(await stored(id)).toMatchObject({
				item_type: "subtask",
				parent_id: g.epic.id,
				project_id: null,
				epic_id: null,
				phase_id: null,
				sprint_id: null,
			});
		}
		expect(await m.links()).toEqual([]);
	});

	it("refuses Subtasks under Subtasks, and promotes deleted ones", async () => {
		const g = await group();
		const deep = await h.subtask(g.one.key, "Deep");
		await refused(g.epic, { to: "task", children: "subtasks" }, 409, {
			code: "task_has_subtasks",
		});
		await q("UPDATE cards SET deleted_at = now() WHERE id = $1", [deep.id]);
		await q("UPDATE cards SET deleted_at = now() WHERE id = $1", [g.two.id]);
		await convert(g.epic, { to: "task", children: "subtasks" });
		expect(await stored(deep.id)).toMatchObject({
			item_type: "task",
			parent_id: null,
			epic_id: null,
			project_id: h.project,
		});
		expect(await stored(g.two.id)).toMatchObject({
			item_type: "task",
			epic_id: null,
		});
	});

	it("goes to the column of its status, and keeps its completion time", async () => {
		const doing = await h.insertColumn("Doing", { position: 2000 });
		const done = await h.insertColumn("Done", {
			isDone: true,
			position: 3000,
		});
		const working = await h.epic("Working");
		await h.setSlot(working.id, "in_progress");
		await convert(working, { to: "task" });
		expect(await stored(working.id)).toMatchObject({
			column_id: doing,
			done_at: null,
			started_at: null,
		});
		const finished = await h.epic("Finished");
		await h.setSlot(finished.id, "done");
		await q("UPDATE cards SET updated_at = '2026-01-07' WHERE id = $1", [
			finished.id,
		]);
		await convert(finished, { to: "task" });
		const row = await stored(finished.id);
		expect(row.column_id).toBe(done);
		expect(row.done_at.toISOString().slice(0, 10)).toBe("2026-01-07");
	});

	it("falls back to Backlog when its status has no column, and says so", async () => {
		const epic = await h.epic("Working");
		await h.setSlot(epic.id, "in_progress");
		const preview = await convert(epic, { to: "task" });
		expect(rows(preview, "Changes").join(" ")).toMatch(/Status: .* to /);
		const row = await stored(epic.id);
		expect(row.column_id).toBe(h.fx.columnId);
		expect(await slotOf(row.status_id)).toBe("backlog");
	});

	it("refuses a full or missing column, and adds its assignee", async () => {
		const epic = await h.epic();
		await h.task("Occupant");
		await q("UPDATE columns SET wip_limit = 1 WHERE id = $1", [h.fx.columnId]);
		await refused(epic, { to: "task" }, 409, { code: "wip_limit_reached" });
		await q(
			`UPDATE columns SET wip_limit = NULL, is_signable = true,
			 signable_assignee_id = $2 WHERE id = $1`,
			[h.fx.columnId, currentUser.id],
		);
		const assigned = vi.fn();
		domainBus.on(EVENTS.CARD_ASSIGNED, assigned);
		await convert(epic, { to: "task" });
		domainBus.off(EVENTS.CARD_ASSIGNED, assigned);
		expect(
			await q("SELECT user_id FROM card_assignees WHERE card_id = $1", [
				epic.id,
			]),
		).toEqual([{ user_id: currentUser.id }]);
		expect(assigned).toHaveBeenCalledOnce();
		expect(assigned.mock.calls[0][0].payload).toMatchObject({
			cardId: epic.id,
			assigneeId: currentUser.id,
		});
		const second = await h.epic("Second");
		await q("UPDATE columns SET status_role = 'todo' WHERE workspace_id = $1", [
			h.fx.workspaceId,
		]);
		await refused(second, { to: "task" }, 409, {
			code: "status_column_unmappable",
		});
	});
});

describe.skipIf(!process.env.RUN_INTEGRATION)("a retired column", () => {
	const retire = (ids: number[]) =>
		q("UPDATE columns SET retired_at = now() WHERE id = ANY($1::int[])", [ids]);
	const inProgress = (title: string, position: number) =>
		h.insertColumn(title, { role: "in_progress", position });
	const workingEpic = async (title: string) => {
		const epic = await h.epic(title);
		await h.setSlot(epic.id, "in_progress");
		return current(epic.id);
	};

	it("never receives the Task of an Epic whose status maps to it", async () => {
		const gone = await inProgress("Gone", 2000);
		const live = await inProgress("Live", 4000);
		await retire([gone]);
		const first = await h.epic("First");
		await h.setSlot(first.id, "in_progress");
		await convert(await current(first.id), { to: "task" });
		expect((await stored(first.id)).column_id).toBe(live);

		await retire([live]);
		const second = await workingEpic("Second");
		const preview = await convert(second, { to: "task" });
		expect(rows(preview, "Changes").join(" ")).toMatch(/Status: .* to /);
		const [row] = await q("SELECT column_id FROM cards WHERE title = $1", [
			"Second",
		]);
		expect(row.column_id).toBe(h.fx.columnId);
	});
});

describe.skipIf(!process.env.RUN_INTEGRATION)("a round trip", () => {
	it("does not bring back a completion the Epic never had", async () => {
		const task: Item = await h.task("Round");
		await q("UPDATE cards SET done_at = '2026-01-05' WHERE id = $1", [task.id]);
		await h.setSlot(task.id, "done");
		await convert(task, { to: "epic" });
		await convert(await current(task.id), { to: "task" });
		const row = await stored(task.id);
		expect(row.done_at).toBeNull();
		expect(row.item_type).toBe("task");
		const periods = await q(
			"SELECT done_at, returned_at FROM card_flow_absences WHERE card_id = $1",
			[task.id],
		);
		expect(periods).toHaveLength(1);
		expect(periods[0].done_at).not.toBeNull();
		expect(periods[0].returned_at).not.toBeNull();
	});
});
