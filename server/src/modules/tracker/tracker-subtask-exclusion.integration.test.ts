// server/src/modules/tracker/tracker-subtask-exclusion.integration.test.ts
// Requires PostgreSQL. Gated: RUN_INTEGRATION=1
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-subtask-exclusion.integration.test.ts
// Subtasks count nowhere a Task counts (#476).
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
	type Item,
	q,
} from "./subtask-harness.test-support.js";

const BASE = 2530; // Unused by the other collab-fixture suites.
const h = createSubtaskHarness(BASE, currentUser);

let parent: Item;
let child: Item;
let epic: { id: number; key: string };

/** The answers of every reader that counts or lists Tasks. */
async function taskReads() {
	const member = h.fx.member.id;
	const reads: Record<string, unknown> = {};
	for (const path of [
		"/work-items",
		"/tracker/items",
		"/tracker/projects",
		`/tracker/projects/${h.project}/epics`,
		`/tracker/projects/${h.project}/milestones`,
		"/workload",
		`/workload/members/${member}/items`,
		"/workload/attention",
		"/metrics",
		"/metrics/history",
		"/search?q=Hidden",
	]) {
		const res = await h.get(path);
		expect([path, res.status]).toEqual([path, 200]);
		reads[path] = JSON.parse(
			// A parent's own counts are the one place that shows its Subtasks.
			JSON.stringify(res.body, (key, value) =>
				["subtasks", "weekStart"].includes(key) ? undefined : value,
			),
		);
	}
	return reads;
}

describe.runIf(process.env.RUN_INTEGRATION)(
	"subtasks outside Task counts",
	() => {
		beforeEach(async () => {
			await h.reset();
			mockPublishEvent.mockReset().mockResolvedValue(undefined);
			epic = await h.epic();
			parent = await h.task("Visible", {
				projectId: h.project,
				epicId: epic.id,
				assigneeIds: [h.fx.member.id],
			});
		});

		afterAll(async () => {
			await dropCollabWorkspaces(BASE);
			await pool.end();
		});

		it("change no Task list, count or metric", async () => {
			const before = await taskReads();
			child = await h.subtask(parent.key, "Hidden subtask");
			const finished = await h.subtask(parent.key, "Hidden and done");
			for (const id of [child.id, finished.id]) {
				await q(
					"INSERT INTO card_assignees (card_id, user_id) VALUES ($1, $2)",
					[id, h.fx.member.id],
				);
			}
			await q(
				`UPDATE cards SET due_date = '2020-01-01', start_date = '2020-01-01',
			 end_date = '2020-01-01', started_at = now() - interval '1 day' WHERE id = ANY($1)`,
				[[child.id, finished.id]],
			);
			await h.setSlot(finished.id, "done");
			await q("UPDATE cards SET done_at = now() WHERE id = $1", [finished.id]);

			expect(await taskReads()).toEqual(before);
		});

		it("cannot be starred", async () => {
			child = await h.subtask(parent.key);
			const res = await request(h.app).put(h.at(`/stars/task/${child.id}`));
			expect(res.status).toBe(404);
		});

		describe("WIP limits", () => {
			const limit = (column: number, wip: number) =>
				q("UPDATE columns SET wip_limit = $2 WHERE id = $1", [column, wip]);
			const move = async (item: { id: number }, toColumnId: number) =>
				(await h.post(`/cards/${item.id}/move`, { toColumnId, index: 0 }))
					.status;

			it("count Tasks only when creating a Task", async () => {
				await h.subtask(parent.key);
				await limit(h.fx.columnId, 2);
				await h.task("Fits");
				const res = await h.post("/work-items", { title: "Too many" });
				expect(res.status).toBe(409);
			});

			it("count Tasks only when moving, and never refuse a Subtask", async () => {
				const column = await h.insertColumn("Doing");
				await limit(column, 1);
				const [a, b] = [
					await h.subtask(parent.key),
					await h.subtask(parent.key),
				];
				expect(await move(a, column)).toBe(200);
				expect(await move(parent, column)).toBe(200);
				expect(await move(b, column)).toBe(200);
				expect(await move(await h.task("Other"), column)).toBe(409);
			});

			it("count Tasks only when a status change moves the card", async () => {
				const column = await h.insertColumn("Doing");
				await limit(column, 1);
				const statusId = await h.statusId("in_progress");
				const start = async (item: Item) =>
					(await h.patch(`/work-items/${item.key}`, { statusId })).status;
				const [a, b] = [
					await h.subtask(parent.key),
					await h.subtask(parent.key),
				];
				expect(await start(a)).toBe(200);
				expect(await start(parent)).toBe(200);
				expect(await start(b)).toBe(200);
				expect((await h.stored(b.id)).column_id).toBe(column);
				expect(await start(await h.task("Other"))).toBe(409);
			});
		});

		describe("GET /board", () => {
			const board = async (query = "") => {
				const res = await h.get(`/board${query}`);
				expect(res.status).toBe(200);
				return res.body.columns.map((column: any) => [
					column.id,
					column.cards.map((card: any) => card.id),
					column.subtaskCount,
				]);
			};

			it("shows Subtasks on request and always counts them per column", async () => {
				const column = await h.insertColumn("Doing");
				child = await h.subtask(parent.key);
				const moved = await h.subtask(parent.key);
				const gone = await h.subtask(parent.key);
				await q("UPDATE cards SET deleted_at = now() WHERE id = $1", [gone.id]);
				await h.post(`/cards/${moved.id}/move`, {
					toColumnId: column,
					index: 0,
				});
				const hidden = [
					[h.fx.columnId, [parent.id], 1],
					[column, [], 1],
				];
				expect(await board()).toEqual(hidden);
				expect(await board("?subtasks=0")).toEqual(hidden);
				expect(await board("?subtasks=1")).toEqual([
					[h.fx.columnId, [parent.id, child.id], 1],
					[column, [moved.id], 1],
				]);
				const res = await h.get("/board?subtasks=1");
				expect(res.body.columns[1].cards[0]).toMatchObject({
					projectName: "Launch",
					epicId: epic.id,
					parent: { id: parent.id, key: parent.key, title: "Visible" },
				});
			});
		});

		it("leaves a keyless legacy card out of the Subtask count", async () => {
			await insertCard(h.fx.workspaceId, h.fx.columnId, "Legacy");
			const res = await h.get("/board");
			expect(res.body.columns[0]).toMatchObject({ subtaskCount: 0 });
			expect(res.body.columns[0].cards).toHaveLength(2);
		});
	},
);
