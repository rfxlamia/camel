// server/src/modules/tracker/tracker-subtasks.integration.test.ts
// Requires PostgreSQL. Gated: RUN_INTEGRATION=1
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-subtasks.integration.test.ts
// Subtasks: create, list, database rules and inherited fields (#476).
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

import {
	dropCollabWorkspaces,
	insertCard,
} from "../../db/collab-fixture.test-support.js";
import { pool } from "../../db/pool.js";
import {
	createSubtaskHarness,
	keyNumber,
	q,
} from "./subtask-harness.test-support.js";

const BASE = 2520; // Unused by the other collab-fixture suites.
const h = createSubtaskHarness(BASE, currentUser);
const violation = (constraint: string) =>
	expect.objectContaining({ code: "23514", constraint });
const SUBTASK_PARENT = "A Subtask cannot have Subtasks of its own.";

const insertRow = (values: {
	type: string;
	parentId: number | null;
	projectId?: number | null;
	workspaceId?: number;
}) =>
	q(
		`INSERT INTO cards (title, position, workspace_id, item_type, parent_id, project_id, status_id)
		 VALUES ('Raw', 1, $1, $2, $3, $4, $5) RETURNING id`,
		[
			values.workspaceId ?? h.fx.workspaceId,
			values.type,
			values.parentId,
			values.projectId ?? null,
			h.fx.statusId,
		],
	);

async function agentBoardTask() {
	const [board] = await q(
		`INSERT INTO agent_boards (workspace_id, user_id, original_intent)
		 VALUES ($1, $2, 'Agent') RETURNING id`,
		[h.fx.workspaceId, h.fx.member.id],
	);
	const [column] = await q(
		`INSERT INTO columns (title, position, is_done, workspace_id, board_id)
		 VALUES ('Agent', 1, false, $1, $2) RETURNING id`,
		[h.fx.workspaceId, board.id],
	);
	const id = await insertCard(h.fx.workspaceId, column.id, "Agent card");
	await q("UPDATE cards SET key_number = 8001 WHERE id = $1", [id]);
	return { id, boardId: board.id as number };
}

describe.runIf(process.env.RUN_INTEGRATION)("subtasks", () => {
	beforeEach(async () => {
		await h.reset();
		mockPublishEvent.mockReset().mockResolvedValue(undefined);
	});

	afterAll(async () => {
		await dropCollabWorkspaces(BASE);
		await pool.end();
	});

	describe("creating and listing", () => {
		it("creates a Subtask in the first Backlog column", async () => {
			const parent = await h.task("Checkout");
			mockPublishEvent.mockClear();
			const res = await h.createSubtask(parent.key, { title: "  Wire form " });
			expect(res.status).toBe(201);
			expect(res.body).toMatchObject({
				title: "Wire form",
				source: "board",
				columnId: h.fx.columnId,
				version: 1,
				parent: { id: parent.id, key: parent.key, title: "Checkout" },
				subtasks: { done: 0, total: 0, canceled: 0 },
				status: { slot: "backlog" },
			});
			expect(await h.stored(res.body.id)).toMatchObject({
				item_type: "subtask",
				parent_id: parent.id,
				project_id: null,
				phase_id: null,
				epic_id: null,
				plan_position: null,
			});
			expect(await h.events(res.body.id)).toEqual([
				{
					event_type: "create",
					actor_id: h.fx.member.id,
					payload: {
						cardTitle: "Wire form",
						key: res.body.key,
						parentKey: parent.key,
					},
				},
			]);
			expect(await h.events(parent.id)).toHaveLength(1);
			expect(mockPublishEvent.mock.calls).toEqual([
				[
					h.fx.workspaceId,
					expect.objectContaining({
						type: "card.created",
						cardId: res.body.id,
						payload: { key: res.body.key, parentId: parent.id },
					}),
				],
			]);
			expect((await h.stored(parent.id)).version).toBe(parent.version);
		});

		it("draws keys from the sequence of Tasks and Epics", async () => {
			const parent = await h.task();
			const first = keyNumber(parent.key);
			expect(keyNumber((await h.subtask(parent.key)).key)).toBe(first + 1);
			expect(keyNumber((await h.epic()).key)).toBe(first + 2);
			expect(keyNumber((await h.subtask(parent.key)).key)).toBe(first + 3);
			expect(keyNumber((await h.task()).key)).toBe(first + 4);
		});

		it("lists a Task's live Subtasks by key", async () => {
			const parent = await h.task();
			const other = await h.task("Other");
			const a = await h.subtask(parent.key, "A");
			await h.subtask(other.key, "Elsewhere");
			const b = await h.subtask(parent.key, "B");
			const gone = await h.subtask(parent.key, "Gone");
			await q("UPDATE cards SET deleted_at = now() WHERE id = $1", [gone.id]);
			expect(await h.listSubtasks(parent.key)).toEqual([a, b]);
		});

		it("takes an unplaced Task as parent and leaves it unplaced", async () => {
			const parent = await h.unplacedTask();
			const child = await h.subtask(parent.key);
			expect(child.columnId).toBe(h.fx.columnId);
			expect((await h.stored(parent.id)).column_id).toBeNull();
			expect((await h.item(parent.key)).subtasks).toEqual({
				done: 0,
				total: 1,
				canceled: 0,
			});
		});

		it("reads a Subtask and its events by key", async () => {
			const parent = await h.task();
			const child = await h.subtask(parent.key);
			expect(await h.item(child.key)).toEqual(child);
			const events = await h.get(`/work-items/${child.key}/events`);
			expect(events.status).toBe(200);
			expect(events.body.events).toHaveLength(1);
		});

		it.each([
			[{}, "title must be a string"],
			[{ title: "  " }, "title is required"],
			[{ title: "x".repeat(256) }, "title must be 255 characters or less"],
			[{ title: "A", projectId: 1 }, expect.stringContaining("projectId")],
			[{ title: "A", parentId: 1 }, expect.stringContaining("parentId")],
		])("answers 400 for %j", async (body, error) => {
			const parent = await h.task();
			const res = await h.createSubtask(parent.key, body);
			expect(res.status).toBe(400);
			expect(res.body).toEqual({ error });
			expect(await h.listSubtasks(parent.key)).toEqual([]);
		});

		it("refuses a parentId on both Task create routes", async () => {
			const parent = await h.task();
			for (const [path, body] of [
				["/work-items", {}],
				["/cards", { columnId: h.fx.columnId }],
			] as const) {
				const res = await h.post(path, {
					title: "Sneaky",
					parentId: parent.id,
					...body,
				});
				expect(res.status).toBe(400);
				expect(res.body.fieldErrors).toHaveProperty("parentId");
			}
			expect(await q("SELECT 1 FROM cards WHERE title = 'Sneaky'")).toEqual([]);
		});

		it("keeps non-members out", async () => {
			const parent = await h.task();
			await h.subtask(parent.key);
			Object.assign(currentUser, h.fx.outsider);
			const path = `/work-items/${parent.key}/subtasks`;
			expect((await h.get(path)).status).toBe(404);
			expect((await h.post(path, { title: "Mine" })).status).toBe(404);
			// Their own workspace does not open it either.
			const foreign = h.at(path, h.fx.foreignWorkspaceId);
			expect((await request(h.app).get(foreign)).status).toBe(404);
			expect(
				(await request(h.app).post(foreign).send({ title: "Mine" })).status,
			).toBe(404);
			Object.assign(currentUser, h.fx.member);
			expect(await h.listSubtasks(parent.key)).toHaveLength(1);
		});
	});

	describe("the Backlog column", () => {
		it("refuses a Subtask without a Backlog column and uses no key", async () => {
			const parent = await h.task();
			await q("UPDATE columns SET status_role = 'todo' WHERE id = $1", [
				h.fx.columnId,
			]);
			const res = await h.createSubtask(parent.key);
			expect(res.status).toBe(409);
			expect(res.body.error).toBe("No Backlog column is configured");
			await q("UPDATE columns SET status_role = 'backlog' WHERE id = $1", [
				h.fx.columnId,
			]);
			expect(keyNumber((await h.subtask(parent.key)).key)).toBe(
				keyNumber(parent.key) + 1,
			);
		});

		it("accepts a Subtask in a full column", async () => {
			const parent = await h.task();
			await q("UPDATE columns SET wip_limit = 1 WHERE id = $1", [
				h.fx.columnId,
			]);
			await h.subtask(parent.key);
		});

		it("assigns the member of a signable column, not a former one", async () => {
			const parent = await h.task();
			await q(
				"UPDATE columns SET is_signable = true, signable_assignee_id = $2 WHERE id = $1",
				[h.fx.columnId, h.fx.member.id],
			);
			const res = await h.createSubtask(parent.key);
			expect(res.body.assignees).toEqual([
				expect.objectContaining({ id: h.fx.member.id }),
			]);
			await q("UPDATE columns SET signable_assignee_id = $2 WHERE id = $1", [
				h.fx.columnId,
				h.fx.outsider.id,
			]);
			const refused = await h.createSubtask(parent.key);
			expect(refused.status).toBe(400);
			expect(await h.listSubtasks(parent.key)).toHaveLength(1);
		});
	});

	describe("the parent", () => {
		it("must be a live Task of this workspace, on its Board or unplaced", async () => {
			const parent = await h.task();
			const child = await h.subtask(parent.key);
			const epic = await h.epic();
			const gone = await h.task("Gone");
			await q("UPDATE cards SET deleted_at = now() WHERE id = $1", [gone.id]);
			const agent = await agentBoardTask();
			for (const [key, status, error] of [
				[child.key, 400, SUBTASK_PARENT],
				[epic.key, 404, "task not found"],
				[gone.key, 404, "task not found"],
				["CW-8001", 404, "task not found"],
				["CW-999999", 404, "task not found"],
				["nonsense", 400, "invalid tracker key"],
			] as const) {
				for (const res of [
					await h.createSubtask(key),
					await h.get(`/work-items/${key}/subtasks`),
				]) {
					expect(res.status).toBe(status);
					expect(res.body.error).toBe(error);
				}
			}
			expect(
				await q(
					"SELECT id FROM cards WHERE item_type = 'subtask' AND workspace_id = $1",
					[h.fx.workspaceId],
				),
			).toEqual([{ id: child.id }]);
			await q("DELETE FROM agent_boards WHERE id = $1", [agent.boardId]);
		});

		it("is checked by the database too", async () => {
			const parent = await h.task();
			const child = await h.subtask(parent.key);
			const epic = await h.epic();
			const gone = await h.task("Gone");
			await q("UPDATE cards SET deleted_at = now() WHERE id = $1", [gone.id]);
			const agent = await agentBoardTask();
			const foreign = await insertCard(
				h.fx.foreignWorkspaceId,
				h.fx.foreignColumnId,
			);
			const [{ next }] = await q(
				"SELECT nextval(pg_get_serial_sequence('cards', 'id'))::int + 1 AS next",
			);
			for (const parentId of [
				child.id,
				epic.id,
				gone.id,
				agent.id,
				foreign,
				next, // The new row itself.
			]) {
				await expect(insertRow({ type: "subtask", parentId })).rejects.toEqual(
					violation("cards_subtask_parent"),
				);
			}
			await expect(
				insertRow({ type: "subtask", parentId: null }),
			).rejects.toEqual(violation("cards_subtask_shape"));
			for (const type of ["task", "epic"]) {
				await expect(
					insertRow({ type, parentId: parent.id, projectId: h.project }),
				).rejects.toEqual(violation("cards_subtask_shape"));
			}
			await q("DELETE FROM agent_boards WHERE id = $1", [agent.boardId]);
		});

		it("never changes, and neither does a row's type", async () => {
			const parent = await h.task();
			const other = await h.task("Other");
			const child = await h.subtask(parent.key);
			await expect(
				q("UPDATE cards SET parent_id = $2 WHERE id = $1", [
					child.id,
					other.id,
				]),
			).rejects.toEqual(violation("cards_parent_fixed"));
			await expect(
				q("UPDATE cards SET workspace_id = $2 WHERE id = $1", [
					child.id,
					h.fx.foreignWorkspaceId,
				]),
			).rejects.toEqual(violation("cards_parent_fixed"));
			await expect(
				q(
					"UPDATE cards SET item_type = 'task', parent_id = NULL WHERE id = $1",
					[child.id],
				),
			).rejects.toMatchObject({ code: "23514" });
			await expect(
				q(
					"UPDATE cards SET item_type = 'subtask', parent_id = $2, project_id = NULL WHERE id = $1",
					[other.id, parent.id],
				),
			).rejects.toMatchObject({ code: "23514" });
			// Requests cannot reach either field.
			const res = await h.patch(`/cards/${child.id}`, {
				parentId: other.id,
				itemType: "task",
				title: "Renamed",
			});
			expect(res.status).toBe(200);
			expect(await h.stored(child.id)).toMatchObject({
				title: "Renamed",
				parent_id: parent.id,
				item_type: "subtask",
			});
		});

		it("keeps its workspace and Board, also below a deleted Subtask", async () => {
			const parent = await h.task();
			const child = await h.subtask(parent.key);
			const agent = await agentBoardTask();
			const [{ column_id: agentColumn }] = await q(
				"SELECT column_id FROM cards WHERE id = $1",
				[agent.id],
			);
			// No key number, because the other workspace may use it already.
			const leave = (id: number) =>
				q(
					"UPDATE cards SET workspace_id = $2, key_number = NULL WHERE id = $1",
					[id, h.fx.foreignWorkspaceId],
				);
			const toAgentBoard = (id: number) =>
				q("UPDATE cards SET column_id = $2 WHERE id = $1", [id, agentColumn]);
			for (const deletedAt of [null, "2026-01-01"]) {
				await q("UPDATE cards SET deleted_at = $2 WHERE id = $1", [
					child.id,
					deletedAt,
				]);
				await expect(leave(parent.id)).rejects.toEqual(
					violation("cards_parent_fixed"),
				);
				await expect(toAgentBoard(parent.id)).rejects.toEqual(
					violation("cards_parent_fixed"),
				);
			}
			const alone = await h.task("Alone");
			await toAgentBoard(alone.id);
			await leave(alone.id);
			await q("DELETE FROM cards WHERE id = $1", [alone.id]);
			await q("DELETE FROM agent_boards WHERE id = $1", [agent.boardId]);
		});

		it("must be live before a deleted Subtask comes back", async () => {
			const parent = await h.task();
			const child = await h.subtask(parent.key);
			await q("UPDATE cards SET deleted_at = now() WHERE id = $1", [child.id]);
			await q("UPDATE cards SET deleted_at = now() WHERE id = $1", [parent.id]);
			await expect(
				q("UPDATE cards SET deleted_at = NULL WHERE id = $1", [child.id]),
			).rejects.toEqual(violation("cards_subtask_parent"));
		});

		it("lends the Subtask no project, phase or Epic of its own", async () => {
			const parent = await h.task();
			await expect(
				insertRow({
					type: "subtask",
					parentId: parent.id,
					projectId: h.project,
				}),
			).rejects.toEqual(violation("cards_subtask_shape"));
		});
	});

	describe("inherited fields and progress", () => {
		it("follow the parent's project and Epic at once", async () => {
			const epic = await h.epic();
			const parent = await h.task("Task", {
				projectId: h.project,
				epicId: epic.id,
			});
			const child = await h.subtask(parent.key);
			const read = async () => {
				const card = await h.get(`/cards/${child.id}`);
				expect(card.status).toBe(200);
				return [
					await h.item(child.key),
					(await h.listSubtasks(parent.key))[0],
					card.body,
				];
			};
			for (const body of await read()) {
				expect(body).toMatchObject({
					projectId: h.project,
					epicId: epic.id,
					phaseId: null,
					parent: { id: parent.id, key: parent.key, title: "Task" },
				});
			}
			expect((await read())[2].projectName).toBe("Launch");

			const second = await h.insertProject("Second");
			const moved = await h.confirmedPatch(`/cards/${parent.id}`, {
				projectId: second,
				epicId: null,
				title: "Renamed",
			});
			expect(moved.status).toBe(200);
			for (const body of await read()) {
				expect(body).toMatchObject({
					projectId: second,
					epicId: null,
					parent: { title: "Renamed" },
				});
			}
			expect((await read())[2].projectName).toBe("Second");
			expect((await h.stored(child.id)).version).toBe(1);
		});

		it("counts done and not canceled Subtasks on the parent", async () => {
			const parent = await h.task();
			for (const slot of ["done", "in_progress", "backlog", "canceled"]) {
				await h.setSlot((await h.subtask(parent.key, slot)).id, slot);
			}
			const gone = await h.subtask(parent.key, "gone");
			await q("UPDATE cards SET deleted_at = now() WHERE id = $1", [gone.id]);

			const expected = { done: 1, total: 3, canceled: 1 };
			expect((await h.item(parent.key)).subtasks).toEqual(expected);
			const list = await h.get("/work-items");
			expect(
				list.body.map((item: any) => [item.key, item.subtasks, item.parent]),
			).toEqual([[parent.key, expected, null]]);
			const board = await h.get("/board");
			expect(
				board.body.columns.flatMap((column: any) =>
					column.cards.map((c: any) => [c.id, c.subtasks, c.parent]),
				),
			).toEqual([[parent.id, expected, null]]);
			const card = await h.get(`/cards/${parent.id}`);
			expect(card.body).toMatchObject({ subtasks: expected, parent: null });
		});
	});

	describe("at the same time as other writes", () => {
		it("gives two new Subtasks their own key and position", async () => {
			const parent = await h.task();
			const made = await Promise.all(
				["A", "B", "C"].map((title) => h.subtask(parent.key, title)),
			);
			expect(new Set(made.map((item) => item.key)).size).toBe(3);
			const rows = await Promise.all(made.map((item) => h.stored(item.id)));
			expect(new Set(rows.map((row) => row.position)).size).toBe(3);
		});

		/** Holds locks as a card move does while a Subtask is created. */
		async function duringMove(
			steps: { before: string[]; after: string[] },
			params: number[],
			parentKey: string,
		) {
			const client = await pool.connect();
			try {
				await client.query("BEGIN");
				for (const sql of steps.before) await client.query(sql, params);
				const creating = h.createSubtask(parentKey).then((res) => res);
				await new Promise((resolve) => setTimeout(resolve, 150));
				for (const sql of steps.after) await client.query(sql, params);
				await client.query("COMMIT");
				return await creating;
			} finally {
				await client.query("ROLLBACK").catch(() => undefined);
				client.release();
			}
		}
		const lockParent =
			"SELECT id FROM cards WHERE id = $1 AND $2 > 0 FOR UPDATE";
		const lockColumn =
			"SELECT id FROM columns WHERE id = $2 AND $1 > 0 FOR UPDATE";

		it("waits for a move of the parent without a deadlock", async () => {
			const parent = await h.task();
			const res = await duringMove(
				{ before: [lockParent], after: [lockColumn] },
				[parent.id, h.fx.columnId],
				parent.key,
			);
			expect(res.status).toBe(201);
		});

		it("waits for a move beside the parent without a deadlock", async () => {
			const parent = await h.task();
			const res = await duringMove(
				{ before: [lockColumn], after: [lockParent] },
				[parent.id, h.fx.columnId],
				parent.key,
			);
			expect(res.status).toBe(201);
		});

		it("answers 409 when the parent stays locked", async () => {
			const parent = await h.task();
			const client = await pool.connect();
			try {
				await client.query("BEGIN");
				await client.query("SELECT 1 FROM cards WHERE id = $1 FOR UPDATE", [
					parent.id,
				]);
				const res = await h.createSubtask(parent.key);
				expect(res.status).toBe(409);
				expect(res.body.code).toBe("tasks_busy");
			} finally {
				await client.query("ROLLBACK");
				client.release();
			}
			expect(await h.listSubtasks(parent.key)).toEqual([]);
		});
	});
});
