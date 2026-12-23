// Integration tests for #494: a project or phase edit and its activity row commit
// or roll back together, and the realtime event goes out only after the commit.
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
import {
	failAfterActivity,
	waitUntilBlockedBy,
} from "../../lib/activity-atomicity.test-support.js";
import { createErrorHandler } from "../../middleware/error-handler.js";
import { api } from "../../routes.js";

const WORKSPACE_ID = 4942;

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
	// Phases go with their project.
	await pool.query("DELETE FROM tracker_projects WHERE workspace_id = $1", [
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
     VALUES ($1, 'Tracker Atomicity Test WS', $2, false) ON CONFLICT (id) DO NOTHING`,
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

const trackerUrl = `/api/workspaces/${WORKSPACE_ID}/tracker`;

async function insertProject(): Promise<number> {
	const { rows } = await pool.query(
		`INSERT INTO tracker_projects (workspace_id, name, icon, position)
     VALUES ($1, 'Before', 'rocket', 1024) RETURNING id`,
		[WORKSPACE_ID],
	);
	return rows[0].id;
}

async function insertPhase(): Promise<number> {
	const { rows } = await pool.query(
		`INSERT INTO tracker_phases (project_id, name, start_date, end_date, position)
     VALUES ($1, 'Before', '2026-01-01', '2026-01-31', 1024) RETURNING id`,
		[await insertProject()],
	);
	return rows[0].id;
}

const cases = [
	{
		kind: "project",
		table: "tracker_projects",
		insert: insertProject,
		url: (id: number) => `${trackerUrl}/projects/${id}`,
		body: { name: "After", icon: "calendar-days", version: 1 },
		stored: { name: "After", icon: "calendar-days", version: 2 },
		eventType: "tracker_project_updated",
		payload: async (id: number): Promise<object> => ({
			projectId: id,
			name: "After",
			icon: "calendar-days",
		}),
		event: "tracker.project.updated",
	},
	{
		kind: "phase",
		table: "tracker_phases",
		insert: insertPhase,
		url: (id: number) => `${trackerUrl}/phases/${id}`,
		body: {
			name: "After",
			startDate: "2026-02-01",
			endDate: "2026-02-28",
			version: 1,
		},
		stored: {
			name: "After",
			start_date: "2026-02-01",
			end_date: "2026-02-28",
			version: 2,
		},
		eventType: "tracker_phase_updated",
		payload: async (id: number): Promise<object> => ({
			phaseId: id,
			projectId: (await readRow("tracker_phases", id)).project_id,
			name: "After",
		}),
		event: "tracker.phase.updated",
	},
];

/** As JSON, so a DATE stays a plain day in every time zone. */
async function readRow(table: string, id: number) {
	const { rows } = await pool.query(
		`SELECT to_jsonb(t) AS row FROM ${table} t WHERE id = $1`,
		[id],
	);
	return rows[0].row;
}

async function activities() {
	const { rows } = await pool.query(
		"SELECT event_type, actor_id, payload FROM card_events WHERE workspace_id = $1 ORDER BY id",
		[WORKSPACE_ID],
	);
	return rows;
}

describe.skipIf(!process.env.RUN_INTEGRATION).each(cases)(
	"a $kind edit and its activity are atomic (#494)",
	({ table, insert, url, body, stored, eventType, payload, event }) => {
		it("changes nothing when the activity write fails", async () => {
			const id = await insert();
			const before = await readRow(table, id);
			const spy = failAfterActivity();
			try {
				const res = await request(app).patch(url(id)).send(body);
				expect(res.status).toBe(500);
				expect(spy).toHaveBeenCalledOnce();
			} finally {
				spy.mockRestore();
			}
			expect(await readRow(table, id)).toEqual(before);
			expect(await activities()).toEqual([]);
			expect(mockPublishEvent).not.toHaveBeenCalled();
		});

		it("publishes after the row and its activity are committed", async () => {
			const id = await insert();
			let seenAtPublish: unknown;
			mockPublishEvent.mockImplementationOnce(async () => {
				seenAtPublish = [
					(await readRow(table, id)).name,
					(await activities()).length,
				];
			});

			const res = await request(app).patch(url(id)).send(body);

			expect(res.status).toBe(200);
			expect(res.body).toMatchObject({ id, name: "After", version: 2 });
			expect(await readRow(table, id)).toMatchObject(stored);
			expect(seenAtPublish).toEqual(["After", 1]);
			expect(await activities()).toEqual([
				{
					event_type: eventType,
					actor_id: mockTestUser.id,
					payload: await payload(id),
				},
			]);
			expect(mockPublishEvent.mock.calls).toEqual([
				[WORKSPACE_ID, { type: event, actor: mockTestUser }],
			]);
		});

		it("answers 404 for an unknown id and 409 for a stale version, recording nothing", async () => {
			const id = await insert();
			const missing = await request(app).patch(url(2147483647)).send(body);
			const stale = await request(app)
				.patch(url(id))
				.send({ ...body, version: 9 });

			expect(missing.status).toBe(404);
			expect(stale.status).toBe(409);
			expect(stale.body.code).toBe("version_conflict");
			expect(await activities()).toEqual([]);
			expect(mockPublishEvent).not.toHaveBeenCalled();
		});

		// Deletes and settings lock the workspace, then the project or phase.
		it("waits for the workspace lock without holding its own row", async () => {
			const id = await insert();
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
					.patch(url(id))
					.send(body)
					.then((res) => res);
				await waitUntilBlockedBy(rows[0].pid);
				await holder.query(
					`UPDATE ${table} SET version = version + 1 WHERE id = $1`,
					[id],
				);
				await holder.query("COMMIT");
				expect((await pending).status).toBe(409);
			} finally {
				await holder.query("ROLLBACK");
				holder.release();
				await pending;
			}
			expect(await activities()).toEqual([]);
			expect(mockPublishEvent).not.toHaveBeenCalled();
		});
	},
);
