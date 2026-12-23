// Integration tests for #494: a column change and its activity row commit or
// roll back together, and the realtime event goes out only after the commit.
//
// Requires a running PostgreSQL instance. Gated behind RUN_INTEGRATION=1.
import "dotenv/config";
import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";

const { mockPublishEvent, mockTestUser } = vi.hoisted(() => ({
	mockPublishEvent: vi.fn(),
	mockTestUser: { id: 1, username: "testuser", displayName: "Test User" },
}));

vi.mock("../../db/redis.js", () => ({
	getRedisClient: vi.fn(),
	connectRedis: vi.fn(),
}));

vi.mock("../../realtime.js", () => ({
	publishEvent: mockPublishEvent,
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
			req.user = mockTestUser;
			next();
		},
	};
});

import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { pool } from "../../db/pool.js";
import * as routeHelpers from "../../lib/helpers.js";
import { createErrorHandler } from "../../middleware/error-handler.js";
import { api } from "../../routes.js";

const WORKSPACE_ID = 4941;

function createTestApp() {
	const app = express();
	app.use(express.json());
	app.use(cookieParser());
	app.use("/api", api);
	app.use(createErrorHandler());
	return app;
}

const app = createTestApp();

async function cleanup() {
	await pool.query("DELETE FROM card_events WHERE workspace_id = $1", [
		WORKSPACE_ID,
	]);
	await pool.query("DELETE FROM columns WHERE workspace_id = $1", [
		WORKSPACE_ID,
	]);
}

async function setupFixtures() {
	await pool.query(
		`INSERT INTO users (id, username, display_name, password_hash)
     VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO NOTHING`,
		[
			mockTestUser.id,
			mockTestUser.username,
			mockTestUser.displayName,
			"hashed",
		],
	);
	await pool.query(
		`INSERT INTO workspaces (id, name, owner_user_id, is_personal)
     VALUES ($1, 'Columns Atomicity Test WS', $2, false) ON CONFLICT (id) DO NOTHING`,
		[WORKSPACE_ID, mockTestUser.id],
	);
	await pool.query(
		`INSERT INTO workspace_members (workspace_id, user_id, role)
     VALUES ($1, $2, 'owner') ON CONFLICT (workspace_id, user_id) DO NOTHING`,
		[WORKSPACE_ID, mockTestUser.id],
	);
}

beforeEach(async () => {
	await setupFixtures();
	await cleanup();
	vi.clearAllMocks();
});

afterEach(async () => {
	await cleanup();
});

afterAll(async () => {
	await pool.query("DELETE FROM workspace_members WHERE workspace_id = $1", [
		WORKSPACE_ID,
	]);
	await pool.query("DELETE FROM workspaces WHERE id = $1", [WORKSPACE_ID]);
});

const columnsUrl = `/api/workspaces/${WORKSPACE_ID}/columns`;

async function insertColumn(title: string): Promise<number> {
	const { rows } = await pool.query(
		`INSERT INTO columns (title, position, workspace_id)
     VALUES ($1, 1000, $2) RETURNING id`,
		[title, WORKSPACE_ID],
	);
	return rows[0].id;
}

async function columnTitles(): Promise<string[]> {
	const { rows } = await pool.query(
		"SELECT title FROM columns WHERE workspace_id = $1 ORDER BY id",
		[WORKSPACE_ID],
	);
	return rows.map((row) => row.title);
}

async function activities() {
	const { rows } = await pool.query(
		"SELECT event_type, actor_id, payload FROM card_events WHERE workspace_id = $1 ORDER BY id",
		[WORKSPACE_ID],
	);
	return rows;
}

/** Writes the activity row for real, then fails, so only a rollback removes it. */
function failAfterActivity() {
	const original = routeHelpers.recordActivity;
	return vi
		.spyOn(routeHelpers, "recordActivity")
		.mockImplementationOnce(async (...args) => {
			await original(...args);
			throw new Error("injected failure after activity");
		});
}

/** Resolves once some backend waits for a lock that `holderPid` holds. */
async function waitUntilBlockedBy(holderPid: number): Promise<void> {
	const deadline = Date.now() + 5000;
	while (Date.now() < deadline) {
		const { rows } = await pool.query(
			"SELECT 1 FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid)) LIMIT 1",
			[holderPid],
		);
		if (rows.length > 0) return;
		await new Promise((resolve) => setTimeout(resolve, 20));
	}
	throw new Error("no backend waited for the lock holder");
}

describe.skipIf(!process.env.RUN_INTEGRATION)(
	"column changes and their activity are atomic (#494)",
	() => {
		it("creates no column when the activity write fails", async () => {
			const spy = failAfterActivity();
			try {
				const res = await request(app).post(columnsUrl).send({ title: "New" });
				expect(res.status).toBe(500);
				expect(spy).toHaveBeenCalledOnce();
			} finally {
				spy.mockRestore();
			}
			expect(await columnTitles()).toEqual([]);
			expect(await activities()).toEqual([]);
			expect(mockPublishEvent).not.toHaveBeenCalled();
		});

		it("keeps the old column when the activity write of a patch fails", async () => {
			const id = await insertColumn("Before");
			const spy = failAfterActivity();
			try {
				const res = await request(app)
					.patch(`${columnsUrl}/${id}`)
					.send({ title: "After" });
				expect(res.status).toBe(500);
				expect(spy).toHaveBeenCalledOnce();
			} finally {
				spy.mockRestore();
			}
			expect(await columnTitles()).toEqual(["Before"]);
			expect(await activities()).toEqual([]);
			expect(mockPublishEvent).not.toHaveBeenCalled();
		});

		it("publishes a created column after its row and activity are committed", async () => {
			let seenAtPublish: unknown;
			mockPublishEvent.mockImplementationOnce(async () => {
				seenAtPublish = [await columnTitles(), (await activities()).length];
			});

			const res = await request(app)
				.post(columnsUrl)
				.send({ title: " New ", statusRole: "todo" });

			expect(res.status).toBe(201);
			expect(res.body).toMatchObject({ title: "New", status_role: "todo" });
			expect(seenAtPublish).toEqual([["New"], 1]);
			expect(await activities()).toEqual([
				{
					event_type: "create",
					actor_id: mockTestUser.id,
					payload: { columnTitle: "New", statusRole: "todo" },
				},
			]);
			expect(mockPublishEvent.mock.calls).toEqual([
				[WORKSPACE_ID, { type: "column.created", actor: mockTestUser }],
			]);
		});

		it("publishes a patched column after its row and activity are committed", async () => {
			const id = await insertColumn("Before");
			let seenAtPublish: unknown;
			mockPublishEvent.mockImplementationOnce(async () => {
				seenAtPublish = [await columnTitles(), (await activities()).length];
			});

			const res = await request(app)
				.patch(`${columnsUrl}/${id}`)
				.send({ title: "After" });

			const payload = {
				columnTitle: "After",
				isSignable: false,
				signableAssigneeId: null,
				color: null,
			};
			expect(res.status).toBe(200);
			expect(res.body).toMatchObject({ id, title: "After" });
			expect(seenAtPublish).toEqual([["After"], 1]);
			expect(await activities()).toEqual([
				{
					event_type: "update",
					actor_id: mockTestUser.id,
					payload: { columnId: id, ...payload },
				},
			]);
			expect(mockPublishEvent.mock.calls).toEqual([
				[
					WORKSPACE_ID,
					{ type: "column.updated", actor: mockTestUser, payload },
				],
			]);
		});

		it("answers 404 for an unknown column and records nothing", async () => {
			const res = await request(app)
				.patch(`${columnsUrl}/2147483647`)
				.send({ title: "After" });

			expect(res.status).toBe(404);
			expect(await activities()).toEqual([]);
			expect(mockPublishEvent).not.toHaveBeenCalled();
		});

		// The status remap locks the workspace, then the columns. A patch that held
		// its column while waiting for the workspace would deadlock with it.
		it("waits for the workspace lock without holding the column", async () => {
			const id = await insertColumn("Before");
			const holder = await pool.connect();
			let pending: Promise<request.Response> | undefined;
			try {
				const { rows } = await holder.query("SELECT pg_backend_pid() AS pid");
				await holder.query("BEGIN");
				await holder.query("SET LOCAL lock_timeout = '300ms'");
				await holder.query(
					"SELECT id FROM workspaces WHERE id = $1 FOR UPDATE",
					[WORKSPACE_ID],
				);
				pending = request(app)
					.patch(`${columnsUrl}/${id}`)
					.send({ title: "After" })
					.then((res) => res);
				await waitUntilBlockedBy(rows[0].pid);
				await holder.query("UPDATE columns SET policy = 'held' WHERE id = $1", [
					id,
				]);
				await holder.query("COMMIT");
				expect((await pending).status).toBe(200);
			} finally {
				await holder.query("ROLLBACK");
				holder.release();
				await pending;
			}
			expect(await columnTitles()).toEqual(["After"]);
		});
	},
);
