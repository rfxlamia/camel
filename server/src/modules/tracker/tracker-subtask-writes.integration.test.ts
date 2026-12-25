// server/src/modules/tracker/tracker-subtask-writes.integration.test.ts
// Requires PostgreSQL. Gated: RUN_INTEGRATION=1
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-subtask-writes.integration.test.ts
// Subtask moves, deletes, refused fields and own metadata (#476).
import { deleteColumnAndCards } from "../../lib/delete-column.test-support.js";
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
import { insertSpareColumns } from "../../lib/spare-columns.test-support.js";
import {
	createSubtaskHarness,
	type Item,
	q,
} from "./subtask-harness.test-support.js";

const BASE = 2540; // Unused by the other collab-fixture suites.
const h = createSubtaskHarness(BASE, currentUser);
const INHERITED = "A Subtask follows its Task's project, phase and Epic.";

/** The smallest upload the attachment route accepts: a PNG header. */
const png = Buffer.alloc(64, 0x61);
png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
png.writeUInt32BE(13, 8);
png.write("IHDR", 12, "ascii");
png.writeUInt32BE(1, 16);
png.writeUInt32BE(1, 20);

let parent: Item;
let child: Item;

const remove = (path: string, body: object = {}) =>
	request(h.app).delete(h.at(path)).send(body);
const isLive = async (id: number) => (await h.stored(id))?.deleted_at === null;

describe.runIf(process.env.RUN_INTEGRATION)("subtask writes", () => {
	beforeEach(async () => {
		await h.reset();
		mockPublishEvent.mockReset().mockResolvedValue(undefined);
		parent = await h.task("Parent");
		child = await h.subtask(parent.key, "Child");
	});

	afterAll(async () => {
		await dropCollabWorkspaces(BASE);
		await pool.end();
	});

	describe("refused fields and routes", () => {
		it.each([
			"projectId",
			"phaseId",
			"epicId",
		])("refuses %s on a Subtask, null included", async (field) => {
			const before = await h.stored(child.id);
			for (const value of [h.project, null]) {
				const res = await h.patch(`/cards/${child.id}`, {
					title: "Changed",
					[field]: value,
				});
				expect(res.status).toBe(400);
				expect(res.body.error).toBe(INHERITED);
			}
			expect(await h.stored(child.id)).toEqual(before);
		});

		it("refuses dependencies, Tracker order and Tracker field edits", async () => {
			for (const [predecessorId, successorId] of [
				[child.id, parent.id],
				[parent.id, child.id],
			]) {
				const res = await h.post(
					`/tracker/projects/${h.project}/dependencies`,
					{ predecessorId, successorId },
				);
				expect(res.status).toBe(400);
			}
			const unplaced = await h.unplacedTask();
			const order = await h.patch(`/work-items/${child.key}/position`, {
				beforeKey: unplaced.key,
			});
			expect(order.status).toBe(409);
			const beside = await h.patch(`/work-items/${unplaced.key}/position`, {
				beforeKey: child.key,
			});
			expect(beside.status).toBe(400);
			const edit = await h.patch(`/work-items/${child.key}`, {
				projectId: h.project,
			});
			expect(edit.status).toBe(409);
			expect(edit.body.code).toBe("board_item_use_card_api");
			expect((await h.stored(child.id)).version).toBe(1);
		});

		it("refuses to move a Subtask or its Task to an agent board", async () => {
			const [agent] = await q(
				`INSERT INTO agent_boards (workspace_id, user_id, original_intent)
				 VALUES ($1, $2, 'Agent') RETURNING id`,
				[h.fx.workspaceId, h.fx.member.id],
			);
			const column = await h.insertColumn("Agent");
			await q("UPDATE columns SET board_id = $2 WHERE id = $1", [
				column,
				agent.id,
			]);
			for (const item of [parent, child]) {
				const res = await h.post(`/cards/${item.id}/move`, {
					toColumnId: column,
					index: 0,
				});
				expect(res.status).toBe(400);
				expect((await h.stored(item.id)).column_id).toBe(h.fx.columnId);
			}
			// A deleted Subtask can come back, so its Task stays too.
			await q("UPDATE cards SET deleted_at = now() WHERE id = $1", [child.id]);
			const emptied = await h.post(`/cards/${parent.id}/move`, {
				toColumnId: column,
				index: 0,
			});
			expect(emptied.status).toBe(400);
			const alone = await h.task("Alone");
			const res = await h.post(`/cards/${alone.id}/move`, {
				toColumnId: column,
				index: 0,
			});
			expect(res.status).toBe(200);
			await q("DELETE FROM agent_boards WHERE id = $1", [agent.id]);
		});
	});

	describe("deleting", () => {
		it("refuses a Task with live Subtasks, on the Board or not", async () => {
			const unplaced = await h.unplacedTask();
			const other = await h.subtask(unplaced.key);
			for (const [path, task, sub] of [
				[`/cards/${parent.id}`, parent, child],
				[`/work-items/${unplaced.key}`, unplaced, other],
			] as const) {
				const refused = await remove(path);
				expect(refused.status).toBe(409);
				expect(refused.body).toEqual({
					error: "This task has Subtasks. Delete them first.",
					code: "task_has_subtasks",
				});
				expect(await isLive(task.id)).toBe(true);
				expect((await remove(`/cards/${sub.id}`)).status).toBe(204);
				expect((await remove(path)).status).toBe(204);
				expect(await isLive(task.id)).toBe(false);
			}
		});

		it("does not delete a Task while a Subtask is being added", async () => {
			const task = await h.task("Busy");
			const client = await pool.connect();
			try {
				await client.query("BEGIN");
				const { rows } = await client.query("SELECT pg_backend_pid() AS pid");
				await client.query(
					`INSERT INTO cards (title, position, workspace_id, item_type, parent_id, status_id, column_id)
					 VALUES ('Racing', 9, $1, 'subtask', $2, $3, $4)`,
					[h.fx.workspaceId, task.id, h.fx.statusId, h.fx.columnId],
				);
				const deleting = remove(`/cards/${task.id}`).then((res) => res);
				await waitUntilBlockedBy(rows[0].pid);
				await client.query("COMMIT");
				expect((await deleting).status).toBe(409);
			} finally {
				client.release();
			}
			expect(await isLive(task.id)).toBe(true);
		});

		it("refuses to delete a column that holds a Task with Subtasks", async () => {
			await insertSpareColumns(h.fx.workspaceId);
			const doing = await h.insertColumn("Doing");
			await h.post(`/cards/${child.id}/move`, { toColumnId: doing, index: 0 });
			mockPublishEvent.mockClear();
			const refused = await deleteColumnAndCards(
				h.app,
				h.at(`/columns/${h.fx.columnId}`),
			);
			expect(refused.status).toBe(409);
			expect(refused.body).toEqual({
				error:
					"A task with Subtasks cannot be deleted here. Check it to move it.",
				code: "column_has_parent_tasks",
			});
			expect(await isLive(parent.id)).toBe(true);
			expect(await isLive(child.id)).toBe(true);
			expect(mockPublishEvent).not.toHaveBeenCalled();
			// The Subtask's own column goes, as it does for a Task.
			expect(
				(await deleteColumnAndCards(h.app, h.at(`/columns/${doing}`))).status,
			).toBe(204);
			expect(await isLive(child.id)).toBe(false);
			expect(
				(await deleteColumnAndCards(h.app, h.at(`/columns/${h.fx.columnId}`)))
					.status,
			).toBe(204);
		});

		it("keeps Subtasks under their Task when the project goes", async () => {
			const res = await remove(`/tracker/projects/${h.project}`);
			expect(res.status).toBeLessThan(300);
			expect(await h.item(child.key)).toMatchObject({
				projectId: null,
				parent: { id: parent.id },
			});
		});
	});

	describe("moving", () => {
		const order = async (columnId: number) =>
			(
				await q(
					"SELECT id FROM cards WHERE column_id = $1 AND deleted_at IS NULL ORDER BY position, id",
					[columnId],
				)
			).map((row) => row.id);
		const move = async (
			item: Item,
			index: number,
			body: object = {},
			toColumnId = h.fx.columnId,
		) => h.post(`/cards/${item.id}/move`, { toColumnId, index, ...body });

		it("reads the index among Tasks, or among all cards", async () => {
			const a = await h.task("A");
			const b = await h.task("B");
			const start = [parent.id, child.id, a.id, b.id];
			expect(await order(h.fx.columnId)).toEqual(start);
			// Tasks without B: parent, A. Index 1 is just before A.
			expect((await move(b, 1)).status).toBe(200);
			expect(await order(h.fx.columnId)).toEqual([
				parent.id,
				child.id,
				b.id,
				a.id,
			]);
			await move(b, 1, { withSubtasks: true });
			expect(await order(h.fx.columnId)).toEqual([
				parent.id,
				b.id,
				child.id,
				a.id,
			]);
			await move(a, 0);
			await move(parent, 2);
			expect(await order(h.fx.columnId)).toEqual([
				a.id,
				b.id,
				child.id,
				parent.id,
			]);
			await move(child, 0, { withSubtasks: true });
			expect((await order(h.fx.columnId))[0]).toBe(child.id);
			expect((await move(a, 0, { withSubtasks: "yes" })).status).toBe(400);
		});

		it("respaces hidden Subtasks with the Tasks around them", async () => {
			const a = await h.task("A");
			const b = await h.task("B");
			for (const [item, position] of [
				[parent, 1],
				[child, 1 + 1e-10],
				[a, 1 + 2e-10],
			] as const) {
				await q("UPDATE cards SET position = $2 WHERE id = $1", [
					item.id,
					position,
				]);
			}
			mockPublishEvent.mockClear();
			expect((await move(b, 1)).status).toBe(200);
			expect(await order(h.fx.columnId)).toEqual([
				parent.id,
				child.id,
				b.id,
				a.id,
			]);
			const rows = await Promise.all(
				[parent, child, b, a].map((item) => h.stored(item.id)),
			);
			expect(new Set(rows.map((row) => row.position)).size).toBe(4);
			expect(mockPublishEvent.mock.calls[0]![1].payload).toMatchObject({
				rebalanced: true,
			});
		});

		it("follows a changed column role", async () => {
			await insertSpareColumns(h.fx.workspaceId);
			const res = await h.patch(`/columns/${h.fx.columnId}`, {
				statusRole: "in_progress",
			});
			expect(res.status).toBe(200);
			expect((await h.item(child.key)).status.slot).toBe("in_progress");
		});
	});

	describe("own metadata", () => {
		it("belongs to the Subtask and leaves its Task alone", async () => {
			await h.insertColumn("Doing");
			const before = await h.stored(parent.id);
			const [vocab] = await q(
				`SELECT
				 (SELECT id FROM tracker_vocabularies WHERE workspace_id = $1 AND kind = 'priority' ORDER BY id LIMIT 1) AS priority,
				 (SELECT id FROM tracker_vocabularies WHERE workspace_id = $1 AND kind = 'label' ORDER BY id LIMIT 1) AS label`,
				[h.fx.workspaceId],
			);
			const ok = async (pending: Promise<request.Response>) => {
				const res = await pending;
				expect([res.status, res.body.error]).toEqual([
					expect.closeTo(200, -1),
					undefined,
				]);
				return res;
			};
			const card = `/cards/${child.id}`;
			await ok(
				h.patch(card, {
					title: "Own title",
					description: "Own text",
					startDate: "2026-01-02",
					dueDate: "2026-01-03",
					priorityId: vocab.priority,
					labelIds: vocab.label ? [vocab.label] : [],
					assigneeIds: [h.fx.member.id],
				}),
			);
			await ok(
				h.patch(`/work-items/${child.key}`, {
					statusId: await h.statusId("in_progress"),
				}),
			);
			const { version } = await h.stored(child.id);
			await ok(h.post(`${card}/checklist`, { version, title: "Step" }));
			await ok(h.post(`${card}/comments`, { body: "Note" }));
			await ok(
				request(h.app)
					.post(h.at(`${card}/attachments`))
					.attach("thumbnail", png, {
						filename: "t.png",
						contentType: "image/png",
					})
					.attach("original", png, {
						filename: "o.png",
						contentType: "image/png",
					})
					.then((res) => res),
			);

			const res = await ok(h.get(card));
			expect(res.body).toMatchObject({
				title: "Own title",
				description: "Own text",
				startDate: "2026-01-02",
				dueDate: "2026-01-03",
				priority: { id: vocab.priority },
				assignees: [{ id: h.fx.member.id }],
				commentCount: 1,
				checklist: { done: 0, total: 1 },
				attachments: [expect.anything()],
				parent: { id: parent.id },
			});
			const activity = await ok(h.get(`${card}/activity`));
			expect(JSON.stringify(activity.body)).toContain("attachment_added");
			expect(await h.stored(parent.id)).toEqual(before);
			expect(await h.events(parent.id)).toHaveLength(1);
			const own = (await ok(h.get(`/cards/${parent.id}`))).body;
			expect(own).toMatchObject({
				commentCount: 0,
				attachments: [],
				assignees: [],
				checklist: { total: 0 },
			});
			await remove(card);
		});
	});
});
