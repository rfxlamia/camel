// #410: the estimate that work item reads carry.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-estimate-reads.integration.test.ts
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
import { createEstimateHarness } from "./estimate-harness.test-support.js";
import { type Item, q } from "./subtask-harness.test-support.js";

const BASE = 2930; // Unused by the other collab-fixture suites.
const h = createEstimateHarness(BASE, currentUser);
const { budi, citra } = h;
const UNKNOWN = { minutes: null, missing: 1 };

let task: Item;

const listed = async (path = "/work-items") => {
	const res = await h.get(path);
	expect(res.status).toBe(200);
	const items = (res.body.subtasks ?? res.body) as {
		id: number;
		estimate: unknown;
	}[];
	return new Map(items.map(({ id, estimate }) => [id, estimate]));
};
const read = async (item: Item) => {
	const res = await h.get(`/work-items/${item.key}`);
	expect(res.status).toBe(200);
	return res.body.estimate;
};

describe.runIf(process.env.RUN_INTEGRATION)("estimates on item reads", () => {
	beforeEach(async () => {
		await h.reset();
		mockPublishEvent.mockReset().mockResolvedValue(undefined);
		task = await h.task("Checkout form");
	});

	afterAll(async () => {
		await dropCollabWorkspaces(BASE);
		await pool.end();
	});

	it("tells zero, unknown and partly known apart, like the endpoint", async () => {
		const [zero, partly] = [await h.task("Zero"), await h.unplacedTask()];
		await h.assign(zero, budi);
		await h.assign(partly, budi, citra);
		await h.part(zero, budi, 0);
		await h.part(partly, citra, 90);
		const expected = [
			[task, UNKNOWN],
			[zero, { minutes: 0, missing: 0 }],
			[partly, { minutes: 90, missing: 1 }],
		] as const;
		const list = await listed();
		for (const [item, figures] of expected) {
			expect(list.get(item.id)).toEqual(figures);
			expect(await read(item)).toEqual(figures);
			expect(await h.estimate(item)).toMatchObject(figures);
		}
	});

	it("reads a Subtask's own estimate, and a Task's by its source", async () => {
		await h.assign(task, budi);
		await h.part(task, budi, 600);
		const child = await h.subtask(task.key);
		await h.assign(child, citra);
		await h.part(child, citra, 45);
		const known = { minutes: 45, missing: 0 };
		const subtasks = await listed(`/work-items/${task.key}/subtasks`);
		expect(subtasks.get(child.id)).toEqual(known);
		expect(await read(child)).toEqual(known);
		expect((await listed()).get(task.id)).toEqual({ minutes: 600, missing: 0 });
		await h.setSource(task, "subtasks");
		expect((await listed()).get(task.id)).toEqual(known);
	});

	it("is null without a project that estimates, and back with the setting", async () => {
		const child = await h.subtask(task.key);
		await h.assign(task, budi);
		await h.part(task, budi, 30);
		const other = await h.insertProject("No estimates");
		const elsewhere = await h.task("Elsewhere", { projectId: other });
		const loose = await h.task("Loose", {});
		await h.setEnabled(false);
		let list = await listed();
		for (const item of [task, elsewhere, loose]) {
			expect(list.get(item.id)).toBeNull();
			expect(await read(item)).toBeNull();
		}
		expect(
			(await listed(`/work-items/${task.key}/subtasks`)).get(child.id),
		).toBeNull();

		await h.setEnabled(true);
		list = await listed();
		expect(list.get(task.id)).toEqual({ minutes: 30, missing: 0 });
		expect(list.get(elsewhere.id)).toBeNull();
		expect(list.get(loose.id)).toBeNull();
	});

	it("answers a change of the assignees with the new estimate", async () => {
		const loose = await h.unplacedTask();
		await h.assign(loose, budi);
		await h.part(loose, budi, 30);
		const { version } = await h.stored(loose.id);
		const res = await h.patch(`/work-items/${loose.key}`, {
			version,
			assigneeIds: [budi.id, citra.id],
		});
		expect(res.status).toBe(200);
		expect(res.body.estimate).toEqual({ minutes: 30, missing: 1 });
	});
});
