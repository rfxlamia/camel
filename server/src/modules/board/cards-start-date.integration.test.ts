// Requires PostgreSQL. Gated behind RUN_INTEGRATION=1.
// Run: RUN_INTEGRATION=1 npm run test --workspace=server -- src/modules/board/cards-start-date.integration.test.ts
// #266: board cards keep a start date so the project timeline can draw start → due.
import "dotenv/config";
import express from "express";
import request from "supertest";
import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";

const { currentUser } = vi.hoisted(() => ({
	currentUser: { id: 1, username: "start-date-owner", displayName: "Owner" },
}));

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
vi.mock("../../auth.js", async (importOriginal) => {
	const actual = await importOriginal<typeof import("../../auth.js")>();
	return {
		...actual,
		requireAuth: (req: any, _res: any, next: any) => {
			req.user = currentUser;
			next();
		},
	};
});

import { seedTrackerVocabulary } from "../../core/tracker-vocabulary-seed.js";
import { db } from "../../db/kysely.js";
import { pool } from "../../db/pool.js";
import {
	selectBoardWorkItemRows,
	selectWorkItemRows,
} from "../../lib/work-item-response.js";
import { createErrorHandler } from "../../middleware/error-handler.js";
import { api } from "../../routes.js";

const WORKSPACE_ID = 7121; // Isolated from every other integration test.
const base = `/api/workspaces/${WORKSPACE_ID}`;
const ORDER_ERROR = "start date must not be after due date";

const app = express();
app.use(express.json());
app.use("/api", api);
app.use(createErrorHandler());

async function cleanup() {
	for (const sql of [
		"DELETE FROM card_events WHERE workspace_id = $1",
		"DELETE FROM cards WHERE workspace_id = $1",
		"DELETE FROM columns WHERE workspace_id = $1",
		"DELETE FROM tracker_vocabularies WHERE workspace_id = $1",
		"DELETE FROM workspace_members WHERE workspace_id = $1",
		"DELETE FROM workspaces WHERE id = $1",
	]) {
		await pool.query(sql, [WORKSPACE_ID]);
	}
}

async function setup(): Promise<number> {
	await cleanup();
	await pool.query(
		"INSERT INTO users (id, username, display_name, password_hash) VALUES (1, $1, $2, 'test') ON CONFLICT (id) DO UPDATE SET username = EXCLUDED.username, display_name = EXCLUDED.display_name",
		[currentUser.username, currentUser.displayName],
	);
	await pool.query(
		"INSERT INTO workspaces (id, name, owner_user_id, is_personal) VALUES ($1, 'Start Date Workspace', 1, false)",
		[WORKSPACE_ID],
	);
	await pool.query(
		"INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, 1, 'owner')",
		[WORKSPACE_ID],
	);
	await seedTrackerVocabulary(db, WORKSPACE_ID);
	const columns = await pool.query<{ id: number }>(
		"INSERT INTO columns (workspace_id, title, position) VALUES ($1, 'To do', 1024) RETURNING id",
		[WORKSPACE_ID],
	);
	return columns.rows[0]!.id;
}

async function createCard(columnId: number, dueDate: string | null) {
	const res = await request(app)
		.post(`${base}/cards`)
		.send({ columnId, title: "Timeline card", dueDate });
	expect(res.status).toBe(201);
	return res.body as { id: number; key: string; version: number };
}

const patch = (id: number, body: Record<string, unknown>) =>
	request(app).patch(`${base}/cards/${id}`).send(body);

describe.skipIf(!process.env.RUN_INTEGRATION)(
	"PATCH /cards/:id startDate (#266)",
	() => {
		let columnId: number;

		beforeEach(async () => {
			columnId = await setup();
		});
		afterEach(cleanup);
		afterAll(async () => {
			await cleanup();
			await pool.end();
		});

		it("stores the start date and returns it on every read", async () => {
			const card = await createCard(columnId, "2026-12-12");
			const res = await patch(card.id, { startDate: "2026-12-08" });
			expect(res.status).toBe(200);
			expect(res.body.startDate).toBe("2026-12-08");

			const list = await request(app).get(`${base}/work-items`);
			const listed = (list.body as Record<string, unknown>[]).find(
				(item) => item.key === card.key,
			);
			expect(listed).toMatchObject({
				columnId: expect.any(Number),
				startDate: "2026-12-08",
				dueDate: "2026-12-12",
			});

			const one = await request(app).get(`${base}/work-items/${card.key}`);
			expect(one.status).toBe(200);
			expect(one.body.startDate).toBe("2026-12-08");
		});

		it("reads DATE columns as text so no time zone can shift the day", async () => {
			const card = await createCard(columnId, "2026-12-12");
			await patch(card.id, { startDate: "2026-12-08" });
			const merged = await selectWorkItemRows(db)
				.where("c.id", "=", card.id)
				.executeTakeFirstOrThrow();
			expect(merged.start_date).toBe("2026-12-08");
			const board = await selectBoardWorkItemRows(db)
				.where("c.id", "=", card.id)
				.executeTakeFirstOrThrow();
			expect(board.start_date).toBe("2026-12-08");
		});

		it("clears the start date with null", async () => {
			const card = await createCard(columnId, "2026-12-12");
			await patch(card.id, { startDate: "2026-12-08" });
			const res = await patch(card.id, { startDate: null });
			expect(res.status).toBe(200);
			expect(res.body.startDate).toBeNull();
		});

		it("rejects a start after the due date, and a due before the start", async () => {
			const card = await createCard(columnId, "2026-12-12");
			const late = await patch(card.id, { startDate: "2026-12-13" });
			expect(late.status).toBe(400);
			expect(late.body).toEqual({
				error: ORDER_ERROR,
				fieldErrors: { startDate: ORDER_ERROR, dueDate: ORDER_ERROR },
			});

			await patch(card.id, { startDate: "2026-12-08" });
			const early = await patch(card.id, { dueDate: "2026-12-07" });
			expect(early.status).toBe(400);
			expect(early.body.error).toBe(ORDER_ERROR);
		});

		it("checks both dates when one PATCH sends both", async () => {
			const card = await createCard(columnId, "2026-12-12");
			const ok = await patch(card.id, {
				startDate: "2026-12-20",
				dueDate: "2026-12-24",
			});
			expect(ok.status).toBe(200);
			expect(ok.body).toMatchObject({
				startDate: "2026-12-20",
				dueDate: "2026-12-24",
			});
			const bad = await patch(card.id, {
				startDate: "2026-12-24",
				dueDate: "2026-12-20",
			});
			expect(bad.status).toBe(400);
		});

		it("answers a stale version with 409 even when the dates are bad", async () => {
			const card = await createCard(columnId, "2026-12-12");
			await patch(card.id, { title: "Bump" });
			const res = await patch(card.id, {
				startDate: "2026-12-30",
				version: card.version,
			});
			expect(res.status).toBe(409);
		});

		it("still renames a card whose stored dates are out of order", async () => {
			const card = await createCard(columnId, "2026-12-12");
			await pool.query(
				"UPDATE cards SET start_date = '2026-12-20' WHERE id = $1",
				[card.id],
			);
			const res = await patch(card.id, { title: "Renamed" });
			expect(res.status).toBe(200);
		});

		it("logs startDate in the update activity", async () => {
			const card = await createCard(columnId, "2026-12-12");
			await patch(card.id, { startDate: "2026-12-08" });
			const events = await pool.query<{ payload: { changed?: string[] } }>(
				"SELECT payload FROM card_events WHERE card_id = $1 AND event_type = 'update'",
				[card.id],
			);
			expect(events.rows.at(-1)?.payload.changed).toContain("startDate");
		});
	},
);
