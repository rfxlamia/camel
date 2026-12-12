// Requires PostgreSQL with the schema applied. Gated behind RUN_INTEGRATION=1.
// Run: RUN_INTEGRATION=1 npm run test --workspace=server -- src/modules/github/issues-event.integration.test.ts
// #269: one broken workspace must not undo the delivery for the others.
import "dotenv/config";
import { randomUUID } from "node:crypto";
import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";

vi.mock("../../db/redis.js", () => ({
	getRedisClient: vi.fn(),
	connectRedis: vi.fn(),
}));
vi.mock("../../realtime.js", () => ({
	publishEvent: vi.fn().mockResolvedValue(undefined),
	clearPresence: vi.fn(),
	heartbeat: vi.fn(),
	onlineUsers: vi.fn().mockResolvedValue([]),
	sseHandler: vi.fn(),
	createRealtimeHub: vi.fn(),
	initRealtime: vi.fn(),
	workspaceEventChannel: vi.fn(),
	workspacePresenceKey: vi.fn(),
	workspacePresencePattern: vi.fn(),
}));

import { pool } from "../../db/pool.js";
import { publishEvent } from "../../realtime.js";
import {
	cleanupIssueFixture,
	connectRepo,
	deliver,
	type IssueFixture,
	issueBody,
	setupIssueFixture,
	workspaceCards,
} from "./issue-test-fixture.js";

const HEALTHY = { workspaceId: 7273, userId: 72731 };
const BROKEN = { workspaceId: 7274, userId: 72741 };
let healthy: IssueFixture;
let broken: IssueFixture;

describe.skipIf(!process.env.RUN_INTEGRATION)(
	"GitHub issues webhook across workspaces (#269)",
	() => {
		beforeEach(async () => {
			healthy = await setupIssueFixture(HEALTHY.workspaceId, HEALTHY.userId);
			broken = await setupIssueFixture(BROKEN.workspaceId, BROKEN.userId);
			broken.repoId = healthy.repoId;
			await connectRepo(healthy);
			await connectRepo(broken);
			// No status vocabulary: creating a card here throws.
			await pool.query(
				"DELETE FROM tracker_vocabularies WHERE workspace_id = $1",
				[BROKEN.workspaceId],
			);
			vi.mocked(publishEvent).mockClear();
		});
		afterEach(async () => {
			await cleanupIssueFixture(HEALTHY.workspaceId);
			await cleanupIssueFixture(BROKEN.workspaceId);
		});
		afterAll(() => pool.end());

		it("still creates the card in the healthy workspace when another one fails", async () => {
			const res = await deliver(issueBody(healthy, 11));

			expect(res.status).toBe(200);
			expect(await workspaceCards(HEALTHY.workspaceId)).toHaveLength(1);
			expect(await workspaceCards(BROKEN.workspaceId)).toHaveLength(0);
			const published = vi
				.mocked(publishEvent)
				.mock.calls.map(([workspaceId]) => workspaceId);
			expect(published).toEqual([HEALTHY.workspaceId]);
		});
	},
);
