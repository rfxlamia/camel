// #237 (M1): project milestones API against a real database.
// Run: RUN_INTEGRATION=1 npm run test --workspace=server -- src/modules/tracker/tracker-milestones
import "dotenv/config";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const { mockPublishEvent, currentUser } = vi.hoisted(() => ({
	mockPublishEvent: vi.fn(),
	currentUser: { id: 0, username: "", displayName: "" },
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
			req.user = { ...currentUser };
			next();
		},
	};
});

import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import {
	type CollabFixture,
	dropCollabWorkspaces,
	setupCollabFixture,
} from "../../db/collab-fixture.test-support.js";
import { pool } from "../../db/pool.js";
import { createErrorHandler } from "../../middleware/error-handler.js";
import { api } from "../../routes.js";

const BASE = 2400;
const app = express();
app.use(express.json());
app.use(cookieParser());
app.use("/api", api);
app.use(createErrorHandler());

let fx: CollabFixture;
const milestonesPath = (projectId: number, ws = fx.workspaceId) =>
	`/api/workspaces/${ws}/tracker/projects/${projectId}/milestones`;
const milestonePath = (id: number | string, ws = fx.workspaceId) =>
	`/api/workspaces/${ws}/tracker/milestones/${id}`;

async function insertProject(ws: number, name: string, deleted = false) {
	const { rows } = await pool.query(
		`INSERT INTO tracker_projects (workspace_id, name, position, deleted_at)
     VALUES ($1, $2, 1000, $3) RETURNING id`,
		[ws, name, deleted ? new Date() : null],
	);
	return rows[0].id as number;
}

async function milestoneEvents(ws: number) {
	const { rows } = await pool.query(
		`SELECT event_type, card_id, payload FROM card_events
     WHERE workspace_id = $1 AND event_type LIKE 'tracker_milestone_%' ORDER BY id`,
		[ws],
	);
	return rows;
}

beforeEach(async () => {
	fx = await setupCollabFixture(BASE);
	for (const ws of [BASE, BASE + 1]) {
		await pool.query("DELETE FROM tracker_projects WHERE workspace_id = $1", [
			ws,
		]);
	}
	Object.assign(currentUser, fx.member);
	vi.clearAllMocks();
});

afterAll(async () => {
	if (process.env.RUN_INTEGRATION) {
		for (const ws of [BASE, BASE + 1]) {
			await pool.query("DELETE FROM tracker_projects WHERE workspace_id = $1", [
				ws,
			]);
		}
		await dropCollabWorkspaces(BASE);
	}
});

describe.skipIf(!process.env.RUN_INTEGRATION)("project milestones API", () => {
	it("adds milestones and lists them in date order", async () => {
		const projectId = await insertProject(fx.workspaceId, "Launch");
		const late = await request(app).post(milestonesPath(projectId)).send({
			name: "  GA ",
			startDate: "2026-12-18",
			endDate: "2026-12-20",
		});
		expect(late.status).toBe(201);
		expect(late.body).toEqual({
			id: expect.any(Number),
			projectId,
			name: "GA",
			startDate: "2026-12-18",
			endDate: "2026-12-20",
			createdAt: expect.any(String),
		});
		await request(app)
			.post(milestonesPath(projectId))
			.send({ name: "Beta", startDate: "2026-12-08", endDate: "2026-12-08" })
			.expect(201);

		const list = await request(app).get(milestonesPath(projectId));
		expect(list.status).toBe(200);
		expect(
			list.body.milestones.map((m: { name: string; startDate: string }) => [
				m.name,
				m.startDate,
			]),
		).toEqual([
			["Beta", "2026-12-08"],
			["GA", "2026-12-18"],
		]);
	});

	it("rejects a bad name or date with 400", async () => {
		const projectId = await insertProject(fx.workspaceId, "Launch");
		for (const body of [
			{ name: "", startDate: "2026-12-20", endDate: "2026-12-20" },
			{ name: "x".repeat(201), startDate: "2026-12-20", endDate: "2026-12-20" },
			{ name: "Beta", startDate: "2026-02-30", endDate: "2026-12-20" },
			{ name: "Beta", startDate: "20-12-2026", endDate: "2026-12-20" },
			{ name: "Beta", startDate: "2026-12-20", endDate: "2026-12-01" },
		]) {
			const res = await request(app).post(milestonesPath(projectId)).send(body);
			expect(res.status).toBe(400);
			expect(typeof res.body.error).toBe("string");
		}
		expect((await request(app).get(milestonesPath(0))).status).toBe(400);
		expect((await request(app).delete(milestonePath("abc"))).status).toBe(400);
	});

	it("returns 404 for foreign, deleted or missing projects and milestones", async () => {
		const foreign = await insertProject(fx.foreignWorkspaceId, "Theirs");
		const deleted = await insertProject(fx.workspaceId, "Gone", true);
		const body = {
			name: "M",
			startDate: "2026-12-20",
			endDate: "2026-12-20",
		};
		for (const id of [foreign, deleted, 999999]) {
			expect((await request(app).get(milestonesPath(id))).status).toBe(404);
			expect(
				(await request(app).post(milestonesPath(id)).send(body)).status,
			).toBe(404);
		}
		const { rows } = await pool.query(
			`INSERT INTO tracker_milestones (workspace_id, project_id, name, start_date, end_date)
       VALUES ($1, $2, 'Theirs', '2026-12-20', '2026-12-20') RETURNING id`,
			[fx.foreignWorkspaceId, foreign],
		);
		expect((await request(app).delete(milestonePath(rows[0].id))).status).toBe(
			404,
		);
		expect((await request(app).delete(milestonePath(999999))).status).toBe(404);
		expect(mockPublishEvent).not.toHaveBeenCalled();
	});

	it("keeps non-members out", async () => {
		const projectId = await insertProject(fx.workspaceId, "Launch");
		Object.assign(currentUser, fx.outsider);
		const res = await request(app).get(milestonesPath(projectId));
		expect([403, 404]).toContain(res.status);
	});

	it("records one event and publishes an update per add and remove", async () => {
		const projectId = await insertProject(fx.workspaceId, "Launch");
		const created = await request(app)
			.post(milestonesPath(projectId))
			.send({ name: "Beta", startDate: "2026-12-08", endDate: "2026-12-08" });
		expect(created.status).toBe(201);
		expect(
			(await request(app).delete(milestonePath(created.body.id))).status,
		).toBe(204);

		const events = await milestoneEvents(fx.workspaceId);
		expect(events.map((e) => e.event_type)).toEqual([
			"tracker_milestone_created",
			"tracker_milestone_deleted",
		]);
		expect(events[0]).toMatchObject({
			card_id: null,
			payload: { milestoneId: created.body.id, projectId, name: "Beta" },
		});
		expect(mockPublishEvent).toHaveBeenCalledTimes(2);
		for (const call of mockPublishEvent.mock.calls) {
			expect(call[0]).toBe(fx.workspaceId);
			expect(call[1]).toMatchObject({ type: "tracker.project.updated" });
		}
		const after = await request(app).get(milestonesPath(projectId));
		expect(after.body.milestones).toEqual([]);
	});
});
