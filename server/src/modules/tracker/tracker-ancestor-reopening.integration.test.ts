// server/src/modules/tracker/tracker-ancestor-reopening.integration.test.ts
// Requires PostgreSQL. Gated: RUN_INTEGRATION=1
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-ancestor-reopening.integration.test.ts
// Opening work under completed ancestors asks first and reopens them all (#476).
import "dotenv/config";
import request from "supertest";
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
import { runWithAncestors } from "../../lib/ancestor-reopening.js";
import {
	createSubtaskHarness,
	during,
	type Item,
	q,
} from "./subtask-harness.test-support.js";

const BASE = 2570; // Unused by the other collab-fixture suites.
const h = createSubtaskHarness(BASE, currentUser);

type Ref = { id: number; version: number };
type Epic = { id: number; key: string; version: number };

let doing: number;
let done: number;
let epic: Epic;
let parent: Item;
let child: Item;

const versionOf = async (id: number) => (await h.stored(id)).version;
const refs = async (...items: { id: number }[]): Promise<Ref[]> =>
	Promise.all(
		items.map(async ({ id }) => ({ id, version: await versionOf(id) })),
	);
const setStatus = async (
	item: { key: string },
	slot: string,
	extra: object = {},
) =>
	h.patch(`/work-items/${item.key}`, {
		statusId: await h.statusId(slot),
		...extra,
	});
const move = (item: { id: number }, toColumnId: number, extra: object = {}) =>
	h.post(`/cards/${item.id}/move`, { toColumnId, index: 0, ...extra });
const slotOf = async (id: number) =>
	(
		await q(
			`SELECT st.slot FROM cards AS c
			 JOIN tracker_vocabularies AS st ON st.id = c.status_id WHERE c.id = $1`,
			[id],
		)
	)[0].slot as string;
const published = () =>
	mockPublishEvent.mock.calls.map(([, event]) => [
		event.type,
		event.cardId ?? event.trackerItemId,
	]);

/** Expects the list of ancestors, with nothing stored or published. */
async function asks(
	send: () => Promise<request.Response>,
	expected: { id: number; key: string; title: string; type: string }[],
) {
	const before = await h.snapshot();
	mockPublishEvent.mockClear();
	const res = await send();
	expect(res.body).toEqual({
		error: "This change also reopens completed work. Confirm it first.",
		code: "completed_ancestors",
		ancestors: await Promise.all(
			expected.map(async (a) => ({ ...a, version: await versionOf(a.id) })),
		),
	});
	expect(res.status).toBe(409);
	expect(await h.snapshot()).toEqual(before);
	expect(mockPublishEvent).not.toHaveBeenCalled();
}

/** Expects this answer, with nothing stored or published. */
async function keeps(
	send: () => Promise<request.Response>,
	status: number,
	body: object,
) {
	const before = await h.snapshot();
	mockPublishEvent.mockClear();
	const res = await send();
	expect(res.body).toMatchObject(body);
	expect(res.status).toBe(status);
	expect(await h.snapshot()).toEqual(before);
	expect(mockPublishEvent).not.toHaveBeenCalled();
}

const theTask = () => ({
	id: parent.id,
	key: parent.key,
	title: "Parent",
	type: "task",
});
const theEpic = () => ({
	id: epic.id,
	key: epic.key,
	title: "Checkout",
	type: "epic",
});

describe.skipIf(!process.env.RUN_INTEGRATION)("ancestor reopening", () => {
	beforeEach(async () => {
		await h.reset();
		doing = await h.insertColumn("Doing", { position: 2000 });
		done = await h.insertColumn("Done", {
			role: "todo",
			isDone: true,
			position: 3000,
		});
		epic = await h.epic();
		parent = await h.task("Parent", { projectId: h.project, epicId: epic.id });
		child = await h.subtask(parent.key);
		expect((await move(child, done)).status).toBe(200);
		expect((await move(parent, done)).status).toBe(200);
		await h.setSlot(epic.id, "done");
		mockPublishEvent.mockClear();
	});

	afterAll(async () => {
		await dropCollabWorkspaces(BASE);
		await pool.end();
	});

	describe("asks before", () => {
		it("a Subtask reopens or is created, by every route", async () => {
			const both = [theTask(), theEpic()];
			await asks(() => move(child, doing), both);
			await asks(() => setStatus(child, "backlog"), both);
			await asks(() => h.createSubtask(parent.key), both);
			await h.setSlot(epic.id, "in_progress");
			await asks(() => move(child, doing), [theTask()]);
			await asks(() => h.createSubtask(parent.key), [theTask()]);
		});

		it("a Task reopens, on the Board and unplaced", async () => {
			await asks(() => move(parent, doing), [theEpic()]);
			await asks(() => setStatus(parent, "in_progress"), [theEpic()]);
			const loose = await h.unplacedTask();
			await h.setSlot(loose.id, "done");
			await q("UPDATE cards SET epic_id = $2 WHERE id = $1", [
				loose.id,
				epic.id,
			]);
			await asks(() => setStatus(loose, "todo"), [theEpic()]);
			await asks(() => setStatus(loose, "todo", { title: "x" }), [theEpic()]);
		});

		it("skipping a canceled Task but not its Done Epic", async () => {
			await h.setSlot(parent.id, "canceled");
			await asks(() => move(child, doing), [theEpic()]);
			await asks(() => h.createSubtask(parent.key), [theEpic()]);
			await expect(h.setSlot(child.id, "todo")).rejects.toMatchObject({
				constraint: "cards_done_epic",
			});
			const res = await move(child, doing, {
				reopenAncestors: await refs(epic),
			});
			expect(res.status).toBe(200);
			expect(await slotOf(parent.id)).toBe("canceled");
			expect(await slotOf(epic.id)).toBe("in_progress");
		});

		it("nothing when no completed ancestor is above", async () => {
			await h.setSlot(epic.id, "in_progress");
			expect((await move(parent, doing)).status).toBe(200);
			expect((await move(child, doing)).status).toBe(200);
		});
	});

	it("refuses a column change that opens a Subtask of a canceled Task", async () => {
		const second = await h.insertColumn("Shipped", {
			role: "todo",
			position: 4000,
		});
		await h.setSlot(parent.id, "canceled");
		await q("UPDATE cards SET column_id = $2 WHERE id = $1", [
			child.id,
			second,
		]);
		await q("UPDATE columns SET is_done = (id = $2) WHERE workspace_id = $1", [
			h.fx.workspaceId,
			second,
		]);
		await keeps(() => h.patch(`/columns/${second}`, { isDone: false }), 409, {
			code: "epic_done",
		});
	});

	describe("after the confirmation", () => {
		it("reopens the Task and Epic with the Subtask's move", async () => {
			const before = {
				task: await versionOf(parent.id),
				epic: await versionOf(epic.id),
				taskEvents: (await h.events(parent.id)).length,
				epicEvents: (await h.events(epic.id)).length,
			};
			const res = await move(child, doing, {
				reopenAncestors: await refs(epic, parent),
			});
			expect(res.status).toBe(200);
			expect(await h.stored(child.id)).toMatchObject({ column_id: doing });
			expect(await h.stored(parent.id)).toMatchObject({
				column_id: doing,
				version: before.task + 1,
				done_at: null,
			});
			expect(await slotOf(parent.id)).toBe("in_progress");
			expect(await slotOf(epic.id)).toBe("in_progress");
			expect(await versionOf(epic.id)).toBe(before.epic + 1);

			const taskEvents = await h.events(parent.id);
			expect(taskEvents).toHaveLength(before.taskEvents + 1);
			expect(taskEvents.at(-1)).toMatchObject({
				event_type: "move",
				actor_id: h.fx.member.id,
			});
			const epicEvents = await h.events(epic.id);
			expect(epicEvents).toHaveLength(before.epicEvents + 1);
			expect(epicEvents.at(-1)).toMatchObject({
				event_type: "tracker_epic_updated",
				actor_id: h.fx.member.id,
				payload: {
					key: epic.key,
					title: "Checkout",
					projectId: h.project,
					changed: ["state"],
					from: "done",
					to: "in_progress",
				},
			});
			expect(published()).toEqual([
				["tracker.project.updated", undefined],
				["card.moved", parent.id],
				["card.moved", child.id],
			]);
		});

		it("reopens them with a status change and a new Subtask", async () => {
			const status = await setStatus(child, "backlog", {
				reopenAncestors: await refs(parent, epic),
			});
			expect(status.status).toBe(200);
			expect(await slotOf(parent.id)).toBe("in_progress");

			await move(child, done);
			await move(parent, done);
			await h.setSlot(epic.id, "done");
			const created = await h.createSubtask(parent.key, {
				title: "Late",
				reopenAncestors: await refs(parent, epic),
			});
			expect(created.status).toBe(201);
			expect(await slotOf(parent.id)).toBe("in_progress");
			expect(await slotOf(epic.id)).toBe("in_progress");
		});

		it("reopens the Epic with its Task, on the Board and unplaced", async () => {
			const res = await setStatus(parent, "backlog", {
				reopenAncestors: await refs(epic),
			});
			expect(res.status).toBe(200);
			expect(await slotOf(parent.id)).toBe("backlog");
			expect(await slotOf(epic.id)).toBe("in_progress");

			const loose = await h.unplacedTask();
			await q("UPDATE cards SET epic_id = $2 WHERE id = $1", [
				loose.id,
				epic.id,
			]);
			for (const extra of [{}, { title: "Renamed" }]) {
				await h.setSlot(parent.id, "done");
				await h.setSlot(loose.id, "done");
				await h.setSlot(epic.id, "done");
				const reopened = await setStatus(loose, "todo", {
					...extra,
					reopenAncestors: await refs(epic),
				});
				expect(reopened.status).toBe(200);
				expect(await slotOf(loose.id)).toBe("todo");
				expect(await slotOf(epic.id)).toBe("in_progress");
			}
		});

		it("puts the Task into Backlog without an In Progress column", async () => {
			await q("DELETE FROM columns WHERE id = $1", [doing]);
			const res = await setStatus(child, "backlog", {
				reopenAncestors: await refs(parent, epic),
			});
			expect(res.status).toBe(200);
			expect(await h.stored(parent.id)).toMatchObject({
				column_id: h.fx.columnId,
			});
			expect(await slotOf(parent.id)).toBe("backlog");
		});

		it("keeps an unplaced Task unplaced", async () => {
			const loose = await h.unplacedTask();
			const sub = await h.subtask(loose.key);
			await move(sub, done);
			await h.setSlot(loose.id, "done");
			mockPublishEvent.mockClear();
			const res = await move(sub, doing, {
				reopenAncestors: await refs(loose),
			});
			expect(res.status).toBe(200);
			expect(await h.stored(loose.id)).toMatchObject({ column_id: null });
			expect(await slotOf(loose.id)).toBe("in_progress");
			expect(published()).toEqual([
				["tracker.updated", loose.id],
				["card.moved", sub.id],
			]);
		});

		it("assigns the member of a signable column to the Task", async () => {
			await q(
				"UPDATE columns SET is_signable = true, signable_assignee_id = $2 WHERE id = $1",
				[doing, h.fx.member.id],
			);
			await setStatus(child, "backlog", {
				reopenAncestors: await refs(parent, epic),
			});
			expect(
				await q("SELECT user_id FROM card_assignees WHERE card_id = $1", [
					parent.id,
				]),
			).toEqual([{ user_id: h.fx.member.id }]);
		});

		it("reopens nothing when the change needs none", async () => {
			const res = await move(child, done, {
				reopenAncestors: await refs(parent, epic),
			});
			expect(res.status).toBe(200);
			expect(await slotOf(parent.id)).toBe("done");
			expect(await slotOf(epic.id)).toBe("done");
		});
	});

	describe("changes nothing", () => {
		it("when the confirmation does not match the ancestors", async () => {
			const both = [theTask(), theEpic()];
			const current = await refs(parent, epic);
			const stale = [current[0], { ...current[1], version: 99 }];
			const foreign = [current[0], { id: child.id, version: 1 }];
			for (const reopenAncestors of [
				stale,
				foreign,
				[current[0]],
				[current[0], current[0]],
			]) {
				await asks(() => move(child, doing, { reopenAncestors }), both);
			}
			await asks(
				async () => move(parent, doing, { reopenAncestors: current }),
				[theEpic()],
			);
		});

		it("when the Task's column is full or missing", async () => {
			await h.task("Filler").then((filler) => move(filler, doing));
			await q("UPDATE columns SET wip_limit = 1 WHERE id = $1", [doing]);
			const reopenAncestors = await refs(parent, epic);
			const reopen = () => setStatus(child, "backlog", { reopenAncestors });
			await keeps(reopen, 409, {
				code: "wip_limit_reached",
				error: `${parent.key} cannot be reopened: its column is at the WIP limit.`,
			});
			await q(
				"UPDATE columns SET status_role = 'todo' WHERE workspace_id = $1",
				[h.fx.workspaceId],
			);
			await keeps(() => setStatus(child, "todo", { reopenAncestors }), 409, {
				code: "status_column_unmappable",
			});
		});

		it("when the change itself fails after the reopening", async () => {
			const reopenAncestors = await refs(epic);
			await h.task("Filler").then((filler) => move(filler, doing));
			await q("UPDATE columns SET wip_limit = 1 WHERE id = $1", [doing]);
			await keeps(() => move(parent, doing, { reopenAncestors }), 409, {
				error: "WIP limit reached for this column",
			});
			await keeps(
				() => move(child, doing, { version: 99, reopenAncestors }),
				409,
				{ code: "version_conflict" },
			);
		});

		it("when the work fails only after the reopening", async () => {
			const run = async (end: () => { kind: string }) => {
				let calls = 0;
				return runWithAncestors({
					workspaceId: h.fx.workspaceId,
					actor: h.fx.member as never,
					subject: { cardId: parent.id },
					confirmed: await refs(epic),
					work: async (trx) => {
						calls++;
						await trx
							.updateTable("cards")
							.set({ status_id: await h.statusId("todo") })
							.where("id", "=", parent.id)
							.execute();
						return { ...end(), calls };
					},
					succeeded: (result) => result.kind === "ok",
				});
			};
			const before = await h.snapshot();
			expect(await run(() => ({ kind: "full" }))).toEqual({
				ok: true,
				result: { kind: "full", calls: 2 },
				reopened: [],
			});
			await expect(
				run(() => {
					throw new Error("broken");
				}),
			).rejects.toThrow("broken");
			expect(await h.snapshot()).toEqual(before);
		});

		it.each([
			"x",
			[],
			[{ id: 1 }],
			[{ id: 1, version: 0 }],
			[{ id: 1.5, version: 1 }],
			[{ id: 2_147_483_648, version: 1 }],
			[{ id: 1, version: 1, extra: true }],
			[
				{ id: 1, version: 1 },
				{ id: 2, version: 1 },
				{ id: 3, version: 1 },
			],
		])("when the confirmation is malformed: %j", async (reopenAncestors) => {
			for (const send of [
				() => move(child, doing, { reopenAncestors }),
				() => setStatus(child, "backlog", { reopenAncestors }),
				() => h.createSubtask(parent.key, { title: "x", reopenAncestors }),
			]) {
				await keeps(send, 400, {
					error:
						"reopenAncestors must list one or two items as { id, version }",
				});
			}
		});
	});

	describe("at the same time as another change", () => {
		const SET = `UPDATE cards SET status_id = (SELECT id FROM tracker_vocabularies
			WHERE workspace_id = cards.workspace_id AND kind = 'status' AND slot = $2),
			version = version + 1 WHERE id = $1`;

		it("an Epic completed meanwhile is shown", async () => {
			await h.setSlot(epic.id, "in_progress");
			const reopenAncestors = await refs(parent);
			const res = await during([[SET, [epic.id, "done"]]], () =>
				move(child, doing, { reopenAncestors }),
			);
			expect(res.status).toBe(409);
			expect(res.body.ancestors.map((a: Item) => a.id)).toEqual([
				parent.id,
				epic.id,
			]);
			expect(await slotOf(parent.id)).toBe("done");
		});

		it("ancestors reopened meanwhile need no question", async () => {
			const res = await during(
				[
					[SET, [epic.id, "in_progress"]],
					[SET, [parent.id, "in_progress"]],
				],
				() => move(child, doing),
				{ waits: false },
			);
			expect(res.status).toBe(200);
		});

		it("two confirmations reopen each ancestor once", async () => {
			const reopenAncestors = await refs(parent, epic);
			const before = await versionOf(epic.id);
			const results = await Promise.all([
				move(child, doing, { reopenAncestors }),
				h.createSubtask(parent.key, { title: "Late", reopenAncestors }),
			]);
			expect(results.map((res) => res.status)).toEqual([200, 201]);
			expect(await versionOf(epic.id)).toBe(before + 1);
			expect(await slotOf(parent.id)).toBe("in_progress");
		});

		it("a move and Mark done in the same columns never answer 500", async () => {
			const mover = await h.task("Mover");
			const marked = await h.task("Marked", {
				projectId: h.project,
				assigneeIds: [h.fx.member.id],
			});
			await move(marked, doing);
			const reopenAncestors = await refs(parent, epic);
			const [reopened, moved, finished] = await Promise.all([
				move(child, doing, { reopenAncestors }),
				move(mover, done),
				request(h.app)
					.post(`/api/my-work/${h.fx.workspaceId}/board/${marked.key}/done`)
					.send({}),
			]);
			expect(moved.status).toBe(200);
			expect(reopened.status).toBe(200);
			expect(finished.status).toBe(200);
		});

		it("a mover holding the Task's new column deadlocks into a retry", async () => {
			const mover = await h.task("Mover");
			await move(mover, doing);
			const reopenAncestors = await refs(parent, epic);
			const res = await during(
				[["SELECT id FROM columns WHERE id = $1 FOR UPDATE", [doing]]],
				() => setStatus(child, "backlog", { reopenAncestors }),
				{
					after: [
						["SELECT id FROM cards WHERE column_id = $1 FOR UPDATE", [done]],
					],
				},
			);
			expect(res.status).toBe(200);
			expect(await slotOf(parent.id)).toBe("in_progress");
		});
	});
});
