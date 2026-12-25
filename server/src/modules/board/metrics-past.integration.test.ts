// #555: past figures stay when a Task is deleted.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/board/metrics-past.integration.test.ts
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../db/redis.js", () => ({
	getRedisClient: vi.fn(),
	connectRedis: vi.fn(),
}));
vi.mock("../../realtime.js", () => ({
	publishEvent: vi.fn().mockResolvedValue(undefined),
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

import { dropCollabWorkspaces } from "../../db/collab-fixture.test-support.js";
import { pool } from "../../db/pool.js";
import { createPastFiguresHarness } from "./metrics-past.test-support.js";

const BASE = 3301;
const h = createPastFiguresHarness(BASE);

describe.skipIf(!process.env.RUN_INTEGRATION)("past figures (#555)", () => {
	beforeEach(async () => {
		await h.setup();
	});

	afterAll(async () => {
		await dropCollabWorkspaces(BASE);
		await pool.end();
	});

	it("keeps completions of deleted Tasks, in past weeks and the newest", async () => {
		const lastWeek = await h.task(20, 16, 10);
		const thisWeek = await h.task(5, 4, 2);
		const before = await h.snapshot();
		expect(before.throughput).toEqual([0, 0, 1, 1]);

		await h.remove(lastWeek);
		await h.remove(thisWeek);

		expect(await h.snapshot()).toEqual(before);
	});

	it("drops deleted open work from current figures only", async () => {
		const open = await h.task(30, 16, null);
		const before = await h.snapshot();
		expect(before.all.wipCount).toBe(1);
		expect(before.wip).toEqual([0, 1, 1, 1]);

		await h.remove(open);
		const after = await h.snapshot();

		expect(after.all.wipCount).toBe(0);
		expect(after.wip).toEqual([0, 1, 1, 0]);
		expect(after.throughput).toEqual(before.throughput);
	});

	it("counts Tasks deleted with no record but their row, and only Tasks", async () => {
		const id = await h.task(20, 16, 10);
		await pool.query("UPDATE cards SET deleted_at = now() WHERE id = $1", [id]);
		// A deleted column-less item never was a board figure.
		const unplaced = await h.task(20, 16, 10);
		await pool.query(
			"UPDATE cards SET column_id = NULL, deleted_at = now() WHERE id = $1",
			[unplaced],
		);

		expect((await h.snapshot()).all.throughput).toBe(1);
	});
});
