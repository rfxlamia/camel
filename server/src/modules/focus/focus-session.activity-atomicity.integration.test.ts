// Integration tests for #494: a focus session change and its activity row commit
// or roll back together, and the realtime event goes out only after the commit.
//
// Requires a running PostgreSQL instance. Gated behind RUN_INTEGRATION=1.
import "dotenv/config";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const { mockPublishEvent, mockTestUser } = vi.hoisted(() => {
	process.env.FOCUS_MODE_ENABLED = "true";
	return {
		mockPublishEvent: vi.fn(),
		mockTestUser: {
			id: 4943,
			username: "focus-atomicity",
			displayName: "Focus Atomicity",
		},
	};
});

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
import { seedTrackerVocabulary } from "../../core/tracker-vocabulary-seed.js";
import { db } from "../../db/kysely.js";
import { pool } from "../../db/pool.js";
import {
	failAfterActivity,
	waitUntilBlockedBy,
} from "../../lib/activity-atomicity.test-support.js";
import { createErrorHandler } from "../../middleware/error-handler.js";
import { api } from "../../routes.js";

const WORKSPACE_ID = 4943;

function createTestApp() {
	const app = express();
	app.use(express.json());
	app.use(cookieParser());
	app.use("/api", api);
	app.use(createErrorHandler());
	return app;
}

const app = createTestApp();

const sessionUrl = `/api/workspaces/${WORKSPACE_ID}/focus-session`;
let taskA: number;
let taskB: number;

async function cleanup() {
	// Everything the fixtures create hangs off the workspace.
	await pool.query("DELETE FROM card_events WHERE workspace_id = $1", [
		WORKSPACE_ID,
	]);
	await pool.query("DELETE FROM cards WHERE workspace_id = $1", [WORKSPACE_ID]);
	await pool.query("DELETE FROM workspaces WHERE id = $1", [WORKSPACE_ID]);
	await pool.query("DELETE FROM users WHERE id = $1", [mockTestUser.id]);
}

async function insertTask(title: string, statusId: number, key: number) {
	const { rows } = await pool.query(
		`INSERT INTO cards (workspace_id, title, position, status_id, key_number)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
		[WORKSPACE_ID, title, key, statusId, key],
	);
	return rows[0].id as number;
}

const INSERT_SESSION = `INSERT INTO focus_sessions (
    user_id, workspace_id, task_source, task_id, return_path, state
  ) VALUES ($1, $2, 'tracker', $3, '/x', 'ready') RETURNING id`;

async function insertSession(taskId: number): Promise<number> {
	const { rows } = await pool.query(INSERT_SESSION, [
		mockTestUser.id,
		WORKSPACE_ID,
		taskId,
	]);
	return rows[0].id;
}

async function sessions() {
	const { rows } = await pool.query(
		"SELECT * FROM focus_sessions WHERE workspace_id = $1 ORDER BY id",
		[WORKSPACE_ID],
	);
	return rows;
}

async function activities() {
	const { rows } = await pool.query(
		"SELECT event_type, actor_id, card_id, payload FROM card_events WHERE workspace_id = $1 ORDER BY id",
		[WORKSPACE_ID],
	);
	return rows;
}

function activity(action: string, sessionId: number) {
	return {
		event_type: "focus_session",
		actor_id: mockTestUser.id,
		card_id: null,
		payload: {
			kind: "focus_session",
			action,
			sessionId,
			workspaceId: WORKSPACE_ID,
			userId: mockTestUser.id,
		},
	};
}

function post(body: Record<string, unknown>) {
	return request(app)
		.post(sessionUrl)
		.send({ source: "tracker", ...body });
}

/** Captures how many activity rows are committed when the event goes out. */
function captureActivitiesAtPublish() {
	const seen: number[] = [];
	mockPublishEvent.mockImplementation(async () => {
		seen.push((await activities()).length);
	});
	return seen;
}

/** Fails the next activity write and expects the request to change nothing. */
async function expectRollback(send: () => request.Test) {
	const before = await sessions();
	const spy = failAfterActivity();
	try {
		const res = await send();
		expect(res.status).toBe(500);
		expect(spy).toHaveBeenCalledOnce();
	} finally {
		spy.mockRestore();
	}
	expect(await sessions()).toEqual(before);
	expect(await activities()).toEqual([]);
	expect(mockPublishEvent).not.toHaveBeenCalled();
}

/** One committed activity, then one event that carries `session`. */
async function expectRecordedThenPublished(
	seen: number[],
	action: string,
	sessionId: number,
	session: unknown,
) {
	expect(seen).toEqual([1]);
	expect(await activities()).toEqual([activity(action, sessionId)]);
	expect(mockPublishEvent.mock.calls).toEqual([
		[
			WORKSPACE_ID,
			{
				type: "focus_session.updated",
				userId: mockTestUser.id,
				workspaceId: WORKSPACE_ID,
				payload: { session },
			},
		],
	]);
}

beforeEach(async () => {
	mockPublishEvent.mockReset();
	if (!process.env.RUN_INTEGRATION) return;
	await cleanup();
	await pool.query(
		"INSERT INTO users (id, username, display_name, password_hash) VALUES ($1, $2, $3, 'x')",
		[mockTestUser.id, mockTestUser.username, mockTestUser.displayName],
	);
	await pool.query(
		"INSERT INTO workspaces (id, name, owner_user_id, is_personal) VALUES ($1, 'Focus Atomicity WS', $2, false)",
		[WORKSPACE_ID, mockTestUser.id],
	);
	await pool.query(
		"INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'owner')",
		[WORKSPACE_ID, mockTestUser.id],
	);
	await seedTrackerVocabulary(db, WORKSPACE_ID);
	const { rows } = await pool.query(
		"SELECT id FROM tracker_vocabularies WHERE workspace_id = $1 AND kind = 'status' LIMIT 1",
		[WORKSPACE_ID],
	);
	taskA = await insertTask("Task A", rows[0].id, 10);
	taskB = await insertTask("Task B", rows[0].id, 20);
});

afterAll(async () => {
	if (process.env.RUN_INTEGRATION) await cleanup();
});

describe.skipIf(!process.env.RUN_INTEGRATION)(
	"starting and switching focus is atomic with its activity (#494)",
	() => {
		it.each([
			"focus",
			"switch",
		])("starts no session when the activity write of %s fails", async (action) => {
			await expectRollback(() => post({ action, taskId: taskA }));
			expect(await sessions()).toEqual([]);
		});

		it("keeps the old session active when the activity write of a switch fails", async () => {
			const sessionId = await insertSession(taskA);
			await expectRollback(() =>
				post({ action: "switch", taskId: taskB, sessionId, version: 1 }),
			);
			expect(await sessions()).toMatchObject([
				{ id: sessionId, state: "ready", version: 1 },
			]);
		});

		it.each([
			"focus",
			"switch",
		])("publishes a session started by %s after its activity is committed", async (action) => {
			const seen = captureActivitiesAtPublish();

			const res = await post({ action, taskId: taskA });

			expect(res.status).toBe(201);
			expect(res.body.session).toMatchObject({ taskId: taskA, state: "ready" });
			await expectRecordedThenPublished(
				seen,
				"focus",
				res.body.session.id,
				res.body.session,
			);
		});

		it("publishes a switch after its activity is committed", async () => {
			const sessionId = await insertSession(taskA);
			const seen = captureActivitiesAtPublish();

			const res = await post({
				action: "switch",
				taskId: taskB,
				sessionId,
				version: 1,
			});

			expect(res.status).toBe(201);
			expect(res.body.session).toMatchObject({ taskId: taskB, state: "ready" });
			expect(await sessions()).toMatchObject([
				{ id: sessionId, state: "finished", version: 2 },
				{ id: res.body.session.id, state: "ready", task_id: taskB },
			]);
			await expectRecordedThenPublished(
				seen,
				"switch",
				res.body.session.id,
				res.body.session,
			);
		});

		it("answers 409 for a stale switch and records nothing", async () => {
			const sessionId = await insertSession(taskA);

			const res = await post({
				action: "switch",
				taskId: taskB,
				sessionId,
				version: 9,
			});

			expect(res.status).toBe(409);
			expect(res.body).toMatchObject({
				code: "version_conflict",
				session: { id: sessionId },
			});
			expect(await sessions()).toHaveLength(1);
			expect(await activities()).toEqual([]);
			expect(mockPublishEvent).not.toHaveBeenCalled();
		});

		it.each([
			{ rival: "the same task", same: true, status: 201 },
			{ rival: "another task", same: false, status: 409 },
		])("answers $status when a concurrent request started $rival first", async ({
			same,
			status,
		}) => {
			const holder = await pool.connect();
			let pending: Promise<request.Response> | undefined;
			try {
				const { rows } = await holder.query("SELECT pg_backend_pid() AS pid");
				await holder.query("BEGIN");
				const rival = await holder.query(INSERT_SESSION, [
					mockTestUser.id,
					WORKSPACE_ID,
					same ? taskA : taskB,
				]);
				pending = post({ action: "focus", taskId: taskA }).then((res) => res);
				await waitUntilBlockedBy(rows[0].pid);
				await holder.query("COMMIT");

				const res = await pending;
				expect(res.status).toBe(status);
				expect(res.body.session.id).toBe(rival.rows[0].id);
				expect(res.body.code).toBe(same ? undefined : "session_active");
			} finally {
				await holder.query("ROLLBACK");
				holder.release();
				await pending;
			}
			expect(await sessions()).toHaveLength(1);
			expect(await activities()).toEqual([]);
			expect(mockPublishEvent).not.toHaveBeenCalled();
		});

		// Member removal locks the workspace, then the session.
		it("waits for the workspace lock without holding the old session", async () => {
			const sessionId = await insertSession(taskA);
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
				pending = post({
					action: "switch",
					taskId: taskB,
					sessionId,
					version: 1,
				}).then((res) => res);
				await waitUntilBlockedBy(rows[0].pid);
				await holder.query(
					"UPDATE focus_sessions SET version = version + 1 WHERE id = $1",
					[sessionId],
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

const lifecycle = [
	{ action: "start", from: "ready", to: "running" },
	{ action: "pause", from: "running", to: "paused" },
	{ action: "resume", from: "paused", to: "running" },
	{ action: "finish", from: "running", to: "finished" },
];

async function insertSessionIn(state: string): Promise<number> {
	const id = await insertSession(taskA);
	await pool.query(
		`UPDATE focus_sessions
     SET state = $2, running_since = CASE WHEN $2 = 'running' THEN now() END
     WHERE id = $1`,
		[id, state],
	);
	return id;
}

async function insertOrphanedSession(): Promise<number> {
	const id = await insertSessionIn("running");
	await pool.query("UPDATE cards SET deleted_at = now() WHERE id = $1", [
		taskA,
	]);
	return id;
}

function patch(action: string, sessionId: number, version = 1) {
	return request(app).patch(sessionUrl).send({ action, sessionId, version });
}

describe.skipIf(!process.env.RUN_INTEGRATION)(
	"changing and auto-finishing focus is atomic with its activity (#494)",
	() => {
		it.each(
			lifecycle,
		)("keeps the session when the activity write of $action fails", async ({
			action,
			from,
		}) => {
			const id = await insertSessionIn(from);
			await expectRollback(() => patch(action, id));
		});

		it("keeps the session when the activity write of an auto-finish fails", async () => {
			await insertOrphanedSession();
			await expectRollback(() => request(app).get(sessionUrl));
		});

		it.each(
			lifecycle,
		)("publishes $action after its activity is committed", async ({
			action,
			from,
			to,
		}) => {
			const id = await insertSessionIn(from);
			const seen = captureActivitiesAtPublish();

			const res = await patch(action, id);

			expect(res.status).toBe(200);
			expect(res.body.session).toMatchObject({ id, state: to, version: 2 });
			expect(await sessions()).toMatchObject([{ id, state: to, version: 2 }]);
			await expectRecordedThenPublished(
				seen,
				action,
				id,
				action === "finish" ? null : res.body.session,
			);
		});

		it("publishes an auto-finish after its activity is committed", async () => {
			const id = await insertOrphanedSession();
			const seen = captureActivitiesAtPublish();

			const res = await request(app).get(sessionUrl);

			expect(res.status).toBe(200);
			expect(res.body).toEqual({
				session: null,
				autoFinished: { reason: "task_missing", taskKey: null },
			});
			expect(await sessions()).toMatchObject([{ id, state: "finished" }]);
			await expectRecordedThenPublished(seen, "auto_finish", id, null);
		});

		it("answers 409 for a stale change and records nothing", async () => {
			const id = await insertSessionIn("ready");

			const res = await patch("start", id, 9);

			expect(res.status).toBe(409);
			expect(res.body).toMatchObject({
				code: "version_conflict",
				session: { id, state: "ready" },
			});
			expect(await activities()).toEqual([]);
			expect(mockPublishEvent).not.toHaveBeenCalled();
		});

		// Member removal locks the workspace, then the session.
		it.each([
			{
				name: "a change",
				insert: () => insertSessionIn("ready"),
				send: (id: number) => patch("start", id),
				status: 409,
			},
			{
				name: "an auto-finish",
				insert: insertOrphanedSession,
				send: () => request(app).get(sessionUrl),
				status: 200,
			},
		])("waits for the workspace lock without holding the session in $name", async ({
			insert,
			send,
			status,
		}) => {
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
				pending = send(id).then((res) => res);
				await waitUntilBlockedBy(rows[0].pid);
				await holder.query(
					"UPDATE focus_sessions SET version = version + 1 WHERE id = $1",
					[id],
				);
				await holder.query("COMMIT");
				const res = await pending;
				expect(res.status).toBe(status);
				if (status === 200) expect(res.body).toEqual({ session: null });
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
