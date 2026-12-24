// server/src/modules/tracker/tracker-subtask-completion.integration.test.ts
// Requires PostgreSQL. Gated: RUN_INTEGRATION=1
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-subtask-completion.integration.test.ts
// A Task cannot be completed with open Subtasks, on any path (#476).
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
import { waitUntilBlockedBy } from "../../lib/activity-atomicity.test-support.js";
import {
	createSubtaskHarness,
	type Item,
	q,
} from "./subtask-harness.test-support.js";

const BASE = 2560; // Unused by the other collab-fixture suites.
const h = createSubtaskHarness(BASE, currentUser);
const openSubtasks = (n: number) => ({
	error:
		n === 1
			? "1 Subtask is still open. Complete or cancel it first."
			: `${n} Subtasks are still open. Complete or cancel them first.`,
	code: "open_subtasks",
});
const TASK_DONE = {
	error: "This Subtask's task is Done. Reopen the task first.",
	code: "task_done",
};

let doing: number;
let done: number;
let parent: Item;
let child: Item;

const setStatus = async (item: { key: string; id: number }, slot: string) =>
	h.patch(`/work-items/${item.key}`, {
		statusId: await h.statusId(slot),
		version: (await h.stored(item.id)).version,
	});
const move = (item: { id: number }, toColumnId: number) =>
	h.post(`/cards/${item.id}/move`, { toColumnId, index: 0 });
const slotOf = async (item: Item) => (await h.item(item.key)).status.slot;
/** Everything stored about the parent and its Subtasks. */
const snapshot = async () => ({
	cards: await q("SELECT * FROM cards WHERE workspace_id = $1 ORDER BY id", [
		h.fx.workspaceId,
	]),
	columns: await q(
		"SELECT * FROM columns WHERE workspace_id = $1 ORDER BY id",
		[h.fx.workspaceId],
	),
	events: await q(
		"SELECT id FROM card_events WHERE workspace_id = $1 ORDER BY id",
		[h.fx.workspaceId],
	),
});

/** Runs `write` and expects this refusal, with nothing stored or published. */
async function refused(
	write: () => Promise<request.Response>,
	body: { error: string; code: string },
) {
	const before = await snapshot();
	mockPublishEvent.mockClear();
	const res = await write();
	expect(res.body).toEqual(body);
	expect(res.status).toBe(409);
	expect(await snapshot()).toEqual(before);
	expect(mockPublishEvent).not.toHaveBeenCalled();
}

/** Runs `first` in a transaction, `second` once it waits, then commits. */
async function during(
	sql: [string, unknown[]][],
	start: () => Promise<request.Response>,
	{ after = [] as [string, unknown[]][], waits = true } = {},
) {
	const client = await pool.connect();
	try {
		await client.query("BEGIN");
		const { rows } = await client.query("SELECT pg_backend_pid() AS pid");
		for (const [text, params] of sql) await client.query(text, params);
		const pending = start();
		if (waits) await waitUntilBlockedBy(rows[0].pid);
		else await new Promise((resolve) => setTimeout(resolve, 150));
		for (const [text, params] of after) await client.query(text, params);
		await client.query("COMMIT");
		return await pending;
	} finally {
		await client.query("ROLLBACK").catch(() => undefined);
		client.release();
	}
}

describe.runIf(process.env.RUN_INTEGRATION)("completing with Subtasks", () => {
	beforeEach(async () => {
		await h.reset();
		mockPublishEvent.mockReset().mockResolvedValue(undefined);
		doing = await h.insertColumn("Doing", { position: 2000 });
		done = await h.insertColumn("Done", {
			isDone: true,
			role: "todo",
			position: 3000,
		});
		parent = await h.task("Parent", {
			projectId: h.project,
			assigneeIds: [h.fx.member.id],
		});
		child = await h.subtask(parent.key, "Child");
	});

	afterAll(async () => {
		await dropCollabWorkspaces(BASE);
		await pool.end();
	});

	describe("is refused while a Subtask is open", () => {
		it("by status, on the Board and unplaced", async () => {
			await refused(() => setStatus(parent, "done"), openSubtasks(1));
			await h.subtask(parent.key, "Second");
			await refused(() => setStatus(parent, "done"), openSubtasks(2));
			const unplaced = await h.unplacedTask();
			await h.subtask(unplaced.key);
			await refused(() => setStatus(unplaced, "done"), openSubtasks(1));
		});

		it("by a Board move and from My Work", async () => {
			await refused(() => move(parent, done), openSubtasks(1));
			await refused(
				async () =>
					request(h.app)
						.post(`/api/my-work/${h.fx.workspaceId}/board/${parent.key}/done`)
						.send({}),
				openSubtasks(1),
			);
		});

		it("by making the Task's column the Done column", async () => {
			await move(parent, doing);
			await refused(
				() => h.patch(`/columns/${doing}`, { isDone: true }),
				openSubtasks(1),
			);
		});

		it("by raw SQL", async () => {
			await expect(h.setSlot(parent.id, "done")).rejects.toMatchObject({
				code: "23514",
				constraint: "cards_open_subtasks",
			});
		});
	});

	describe("works", () => {
		it("with completed, canceled and deleted Subtasks", async () => {
			const canceled = await h.subtask(parent.key);
			const deleted = await h.subtask(parent.key);
			expect((await move(child, done)).status).toBe(200);
			await h.setSlot(canceled.id, "canceled");
			await q("UPDATE cards SET deleted_at = now() WHERE id = $1", [
				deleted.id,
			]);
			expect((await setStatus(parent, "done")).status).toBe(200);
			expect(await slotOf(parent)).toBe("done");
			// Saving Done again asks nothing.
			expect((await move(parent, done)).status).toBe(200);
			expect((await setStatus(parent, "done")).status).toBe(200);
		});

		it("when nothing completes the Task by itself", async () => {
			expect((await setStatus(child, "done")).status).toBe(200);
			expect(await slotOf(parent)).toBe("backlog");
		});

		it("for canceling a Task, whose Subtasks stay free", async () => {
			const unplaced = await h.unplacedTask();
			const sub = await h.subtask(unplaced.key);
			expect((await setStatus(unplaced, "canceled")).status).toBe(200);
			expect((await move(sub, doing)).status).toBe(200);
			expect((await move(sub, done)).status).toBe(200);
			expect((await move(sub, doing)).status).toBe(200);
			expect((await h.createSubtask(unplaced.key)).status).toBe(201);
			await refused(() => setStatus(unplaced, "done"), openSubtasks(2));
		});
	});

	describe("column settings are judged by their result", () => {
		it("a Task completes together with its last open Subtask", async () => {
			await move(parent, doing);
			await move(child, doing);
			const res = await h.patch(`/columns/${doing}`, { isDone: true });
			expect(res.status).toBe(200);
			expect([await slotOf(parent), await slotOf(child)]).toEqual([
				"done",
				"done",
			]);
		});

		it("a Task reopens together with its Subtask", async () => {
			await move(child, done);
			await move(parent, done);
			const res = await h.patch(`/columns/${doing}`, { isDone: true });
			expect(res.status).toBe(200);
			expect([await slotOf(parent), await slotOf(child)]).toEqual([
				"todo",
				"todo",
			]);
		});

		it("a Subtask is not reopened under a Task that stays Done", async () => {
			// Both finished, but the Subtask still sits in a column that changes.
			await move(child, doing);
			await h.setSlot(child.id, "canceled");
			await setStatus(parent, "done");
			await refused(
				() => h.patch(`/columns/${doing}`, { statusRole: "todo" }),
				TASK_DONE,
			);
		});

		it("deleting another column leaves both alone", async () => {
			const spare = await h.insertColumn("Spare", { position: 4000 });
			const res = await request(h.app)
				.delete(h.at(`/columns/${spare}`))
				.send();
			expect(res.status).toBe(204);
			expect(await slotOf(parent)).toBe("backlog");
		});
	});

	describe("a Done Task", () => {
		beforeEach(async () => {
			await move(child, done);
			await move(parent, done);
		});

		it("takes no new or reopened Subtask", async () => {
			await refused(() => h.createSubtask(parent.key), TASK_DONE);
			await refused(() => setStatus(child, "backlog"), TASK_DONE);
			await refused(() => setStatus(child, "in_progress"), TASK_DONE);
			await refused(() => move(child, doing), TASK_DONE);
			await refused(() => move(child, h.fx.columnId), TASK_DONE);
		});

		it("lets a finished Subtask change between finished states", async () => {
			await h.setSlot(child.id, "canceled");
			expect((await move(child, done)).status).toBe(200);
			expect(
				(await h.patch(`/cards/${child.id}`, { title: "New" })).status,
			).toBe(200);
		});
	});

	describe("at the same time as its Subtasks change", () => {
		const COMPLETE = `UPDATE cards SET status_id = (SELECT id FROM tracker_vocabularies
			WHERE workspace_id = cards.workspace_id AND slot = 'done') WHERE id = $1`;
		const OPEN = COMPLETE.replace("'done'", "'backlog'");
		const LOCK = "SELECT id FROM cards WHERE id = $1 FOR UPDATE";
		const LOCK_COLUMN = "SELECT id FROM columns WHERE id = $1 FOR UPDATE";
		const never500 = (res: request.Response, ...statuses: number[]) =>
			expect(statuses).toContain(res.status);

		beforeEach(async () => {
			await move(child, done);
		});

		it("completing first refuses the new or reopened Subtask", async () => {
			const created = await during(
				[[COMPLETE, [parent.id]]],
				() => h.createSubtask(parent.key),
				{ waits: false },
			);
			expect(created.body).toEqual(TASK_DONE);
			await h.setSlot(parent.id, "backlog");
			const reopened = await during(
				[[COMPLETE, [parent.id]]],
				() => move(child, doing),
				{ waits: false },
			);
			expect(reopened.body).toEqual(TASK_DONE);
			expect(await slotOf(child)).toBe("done");
		});

		it("opening first refuses the completion", async () => {
			const res = await during([[OPEN, [child.id]]], () => move(parent, done));
			expect(res.body).toEqual(openSubtasks(1));
			expect(await slotOf(parent)).toBe("backlog");
		});

		it("two Subtasks reopen into their Task's column", async () => {
			const other = await h.subtask(parent.key);
			await move(other, done);
			await move(parent, doing);
			for (let round = 0; round < 5; round++) {
				const results = await Promise.all([
					move(child, doing),
					move(other, doing),
				]);
				expect(results.map((res) => res.status)).toEqual([200, 200]);
				await move(child, done);
				await move(other, done);
			}
		});

		it("a third card moves into the Task's column", async () => {
			await move(parent, doing);
			const res = await during(
				[[LOCK_COLUMN, [doing]]],
				() => move(child, doing),
				{ after: [[LOCK, [parent.id]]] },
			);
			never500(res, 200);
		});

		it("a card of the Subtask's new column moves to the Task's", async () => {
			await move(parent, doing);
			const third = await h.task("Third");
			const res = await during(
				[
					[LOCK, [third.id]],
					[LOCK_COLUMN, [doing]],
				],
				() => move(child, h.fx.columnId),
				{ after: [[LOCK, [parent.id]]] },
			);
			never500(res, 200);
		});

		it("answers 409 when the Task stays locked", async () => {
			const client = await pool.connect();
			try {
				await client.query("BEGIN");
				await client.query(LOCK, [parent.id]);
				for (const res of [
					await move(child, doing),
					await setStatus(child, "in_progress"),
				]) {
					expect(res.status).toBe(409);
					expect(res.body.code).toBe("tasks_busy");
				}
				// Nothing opens, so nothing waits.
				expect((await move(child, done)).status).toBe(200);
			} finally {
				await client.query("ROLLBACK");
				client.release();
			}
		});
	});
});
