// server/src/modules/tracker/tracker-subtask-my-work.integration.test.ts
// Requires PostgreSQL. Gated: RUN_INTEGRATION=1
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-subtask-my-work.integration.test.ts
// Assigned Subtasks in My Work and the Focus Room (#476).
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
import { createFocusSessionRepo } from "../focus/index.js";
import {
	createSubtaskHarness,
	type Item,
	q,
} from "./subtask-harness.test-support.js";

const BASE = 2550; // Unused by the other collab-fixture suites.
const h = createSubtaskHarness(BASE, currentUser);

let epic: { id: number; key: string };
let parent: Item;
let child: Item;

const myWork = (path = "?scope=active") =>
	request(h.app).get(`/api/my-work${path}`);
const items = async (scope = "active") => {
	const res = await myWork(`?scope=${scope}&workspaceId=${h.fx.workspaceId}`);
	expect(res.status).toBe(200);
	return res.body.items as any[];
};
const markDone = (item: Item, body: object = {}, source = "board") =>
	request(h.app)
		.post(`/api/my-work/${h.fx.workspaceId}/${source}/${item.key}/done`)
		.send(body);
const assign = (cardId: number, userId: number) =>
	q("INSERT INTO card_assignees (card_id, user_id) VALUES ($1, $2)", [
		cardId,
		userId,
	]);

describe.runIf(process.env.RUN_INTEGRATION)("subtasks in My Work", () => {
	beforeEach(async () => {
		await h.reset();
		mockPublishEvent.mockReset().mockResolvedValue(undefined);
		await q(
			"INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'member') ON CONFLICT DO NOTHING",
			[h.fx.workspaceId, h.fx.outsider.id],
		);
		epic = await h.epic();
		parent = await h.task("Parent", {
			projectId: h.project,
			epicId: epic.id,
			assigneeIds: [h.fx.outsider.id],
		});
		child = await h.subtask(parent.key, "Mine");
		await assign(child.id, h.fx.member.id);
	});

	afterAll(async () => {
		await dropCollabWorkspaces(BASE);
		await pool.end();
	});

	it("lists an assigned Subtask once, with its Task's context", async () => {
		await h.insertColumn("Done", { isDone: true, role: "todo" });
		const context = {
			key: child.key,
			title: "Mine",
			columnId: expect.any(Number),
			canMarkDone: true,
			projectId: h.project,
			epicId: epic.id,
			parent: { id: parent.id, key: parent.key, title: "Parent" },
		};
		expect(await items()).toEqual([expect.objectContaining(context)]);
		const detail = await myWork(`/${h.fx.workspaceId}/board/${child.key}`);
		expect(detail.body).toMatchObject(context);
		expect((await myWork("/count")).body.count).toBe(1);

		const second = await h.insertProject("Second");
		await h.confirmedPatch(`/cards/${parent.id}`, {
			title: "Renamed",
			projectId: second,
			epicId: null,
		});
		expect(await items()).toEqual([
			expect.objectContaining({
				projectId: second,
				epicId: null,
				parent: { id: parent.id, key: parent.key, title: "Renamed" },
			}),
		]);
	});

	it("marks a Subtask done and leaves its Task alone", async () => {
		const done = await h.insertColumn("Done", { isDone: true, role: "todo" });
		const before = await h.stored(parent.id);
		expect((await markDone(child, { version: 7 })).status).toBe(409);
		const res = await markDone(child, { version: 1 });
		expect(res.status).toBe(200);
		expect(res.body).toMatchObject({
			key: child.key,
			statusCategory: "completed",
			parent: { key: parent.key },
		});
		const row = await h.stored(child.id);
		expect(row).toMatchObject({ column_id: done, version: 2 });
		expect(row.done_at).not.toBeNull();
		expect((await h.events(child.id)).map((e) => e.event_type)).toEqual([
			"create",
			"move",
		]);
		expect(await h.stored(parent.id)).toEqual(before);
		expect(await items()).toEqual([]);
		expect(await items("all")).toHaveLength(1);
		expect((await myWork("/count")).body.count).toBe(0);
		expect((await h.item(parent.key)).subtasks).toEqual({
			done: 1,
			total: 1,
			canceled: 0,
		});
	});

	it("hides and protects a Subtask from everyone it is not assigned to", async () => {
		await h.insertColumn("Done", { isDone: true, role: "todo" });
		const path = `/${h.fx.workspaceId}/board/${child.key}`;
		Object.assign(currentUser, h.fx.outsider);
		expect((await items()).map((item) => item.key)).toEqual([parent.key]);
		expect((await myWork(path)).status).toBe(404);
		expect((await markDone(child)).status).toBe(404);
		// Assigned, but no longer a member.
		await assign(child.id, h.fx.outsider.id);
		await q(
			"DELETE FROM workspace_members WHERE workspace_id = $1 AND user_id = $2",
			[h.fx.workspaceId, h.fx.outsider.id],
		);
		expect((await myWork(path)).status).toBe(404);
		expect((await markDone(child)).status).toBe(404);
		expect((await h.stored(child.id)).version).toBe(1);
	});

	it("treats a Subtask without a column alike", async () => {
		await q("UPDATE cards SET column_id = NULL WHERE id = $1", [child.id]);
		expect(await items()).toEqual([
			expect.objectContaining({ key: child.key, columnId: null }),
		]);
		const res = await markDone(child, {}, "tracker");
		expect(res.status).toBe(200);
		expect(res.body.statusCategory).toBe("completed");
	});

	it("offers an assigned Subtask to a focus session", async () => {
		const repo = createFocusSessionRepo();
		const find = (source: "board" | "tracker") =>
			repo.findTask(source, child.id, h.fx.workspaceId);
		expect(await find("board")).toMatchObject({ id: child.id, title: "Mine" });
		await q("UPDATE cards SET column_id = NULL WHERE id = $1", [child.id]);
		expect(await find("tracker")).toMatchObject({ id: child.id });
	});
});
