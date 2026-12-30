// Requires PostgreSQL. Gated behind RUN_INTEGRATION=1.
// Run: RUN_INTEGRATION=1 npm run test --workspace=server -- src/modules/tracker/work-item-merged-workspace.integration.test.ts
// A brand-new workspace works end to end on the single work-item table.
import "dotenv/config";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const { SCHEMA, mockCurrentUser } = vi.hoisted(() => ({
	SCHEMA: `wim_ws_${process.pid}_${crypto.randomUUID().replaceAll("-", "")}`,
	mockCurrentUser: { id: 0, username: "ws-user", displayName: "Owner" },
}));

vi.mock("../../db/pool.js", async () => {
	const { createScratchPool } = await import(
		"../../db/scratch-pool-test-support.js"
	);
	return { pool: createScratchPool(SCHEMA) };
});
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
vi.mock("../../auth.js", async (importOriginal) => {
	const actual = await importOriginal<typeof import("../../auth.js")>();
	return {
		...actual,
		requireAuth: (req: any, _res: any, next: any) => {
			req.user = mockCurrentUser;
			next();
		},
	};
});

import { applySchema } from "../../db/migrate.js";
import { pool } from "../../db/pool.js";
import {
	createScratchSchema,
	type ScratchSchema,
} from "../../db/scratch-schema-test-support.js";
import { rows } from "../../db/work-item-merge.test-support.js";
import {
	createMergedApp,
	createWorkspaceThroughRoutes,
	insertUser,
} from "../../db/work-item-merged-app.test-support.js";

const app = createMergedApp();

describe.skipIf(!process.env.RUN_INTEGRATION)(
	"brand-new workspace on the single work-item table",
	() => {
		let s: ScratchSchema;

		beforeAll(async () => {
			s = await createScratchSchema("wim_ws", { schema: SCHEMA });
			await applySchema(s.client);
			mockCurrentUser.id = await insertUser(s, "ws-owner");
		});

		afterAll(async () => {
			await s?.drop();
			await pool.end();
		});

		it("shares Backlog and one key sequence across Tracker and Board creation", async () => {
			const ws = await createWorkspaceThroughRoutes(app, "Fresh Workspace");
			const base = `/api/workspaces/${ws.id}`;
			const [label] = await rows(
				s,
				"SELECT id FROM tracker_vocabularies WHERE workspace_id = $1 AND kind = 'label' ORDER BY id",
				[ws.id],
			);
			expect(label).toBeDefined();

			const tracker = await request(app)
				.post(`${base}/tracker/items`)
				.send({
					title: "first tracker item",
					assigneeIds: [mockCurrentUser.id],
					labelIds: [label.id],
				});
			expect(tracker.status).toBe(201);
			const card = await request(app)
				.post(`${base}/cards`)
				.send({ columnId: ws.columns[0].id, title: "first card" });
			expect(card.status).toBe(201);

			const keyNumber = (key: string) => Number(key.split("-").pop());
			expect([keyNumber(tracker.body.key), keyNumber(card.body.key)]).toEqual([
				1, 2,
			]);
			expect(tracker.body.assignees).toHaveLength(1);
			expect(tracker.body.labels).toHaveLength(1);

			const list = await request(app).get(`${base}/work-items`);
			expect(list.status).toBe(200);
			expect(
				(list.body as { columnId: number | null }[]).map((i) => i.columnId),
			).toEqual([expect.any(Number), expect.any(Number)]);
			const created = await rows(
				s,
				`SELECT c.column_id, v.slot FROM cards c
				 LEFT JOIN tracker_vocabularies v ON v.id=c.status_id
				 WHERE c.workspace_id=$1 ORDER BY c.key_number`,
				[ws.id],
			);
			const expected = { column_id: ws.columns[0].id, slot: "backlog" };
			expect(created).toEqual([expected, expected]);
		});
	},
);
