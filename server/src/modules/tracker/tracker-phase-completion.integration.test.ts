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
import { during } from "../../lib/activity-atomicity.test-support.js";
import { createErrorHandler } from "../../middleware/error-handler.js";
import { api } from "../../routes.js";

const BASE = 2600;
const app = express();
app.use(express.json());
app.use(cookieParser());
app.use("/api", api);
app.use(createErrorHandler());

let fx: CollabFixture;
const ws = () => `/api/workspaces/${fx.workspaceId}`;
const completePath = (id: number) => `${ws()}/tracker/phases/${id}/complete`;
const reopenPath = (id: number) => `${ws()}/tracker/phases/${id}/reopen`;

async function project() {
	const { rows } = await pool.query(
		`INSERT INTO tracker_projects (workspace_id, name, position)
     VALUES ($1, 'Launch', 1000) RETURNING id`,
		[fx.workspaceId],
	);
	return rows[0].id as number;
}
async function phase(projectId: number, name = "Build") {
	const { rows } = await pool.query(
		`INSERT INTO tracker_phases (project_id, name, position, start_date, end_date)
     VALUES ($1, $2, 1000, '2026-12-01', '2026-12-10') RETURNING id, version`,
		[projectId, name],
	);
	return rows[0] as { id: number; version: number };
}
async function task(
	projectId: number,
	phaseId: number,
	category: "backlog" | "completed" | "canceled",
	opts: { parentId?: number; deleted?: boolean } = {},
) {
	const { rows: status } = await pool.query(
		`SELECT id FROM tracker_vocabularies
     WHERE workspace_id = $1 AND kind = 'status' AND category = $2 LIMIT 1`,
		[fx.workspaceId, category],
	);
	const { rows } = await pool.query(
		`INSERT INTO cards (workspace_id, title, column_id, key_number, status_id,
        position, project_id, phase_id, parent_id, deleted_at, item_type)
     SELECT $1, 'T', NULL, COALESCE(max(key_number), 0) + 1, $2, 0,
            CASE WHEN $5::int IS NULL THEN $3::int END,
            CASE WHEN $5::int IS NULL THEN $4::int END,
            $5, $6, CASE WHEN $5::int IS NULL THEN 'task' ELSE 'subtask' END
     FROM cards WHERE workspace_id = $1 RETURNING id`,
		[
			fx.workspaceId,
			status[0].id,
			projectId,
			phaseId,
			opts.parentId ?? null,
			opts.deleted ? new Date() : null,
		],
	);
	return rows[0].id as number;
}
async function row(id: number) {
	const { rows } = await pool.query(
		`SELECT to_char(completed_on,'YYYY-MM-DD') AS on, completion_reason AS reason,
            version, name, to_char(start_date,'YYYY-MM-DD') AS s, to_char(end_date,'YYYY-MM-DD') AS e
     FROM tracker_phases WHERE id = $1`,
		[id],
	);
	return rows[0];
}
async function events(type: string) {
	const { rows } = await pool.query(
		`SELECT payload FROM card_events WHERE workspace_id = $1 AND event_type = $2 ORDER BY id`,
		[fx.workspaceId, type],
	);
	return rows.map((r) => r.payload);
}

beforeEach(async () => {
	fx = await setupCollabFixture(BASE);
	for (const w of [BASE, BASE + 1]) {
		await pool.query("DELETE FROM tracker_projects WHERE workspace_id = $1", [
			w,
		]);
	}
	Object.assign(currentUser, fx.member);
	vi.clearAllMocks();
});

afterAll(async () => {
	if (process.env.RUN_INTEGRATION) {
		for (const w of [BASE, BASE + 1]) {
			await pool.query("DELETE FROM cards WHERE workspace_id = $1", [w]);
			await pool.query("DELETE FROM tracker_projects WHERE workspace_id = $1", [
				w,
			]);
		}
		await dropCollabWorkspaces(BASE);
	}
});

describe.skipIf(!process.env.RUN_INTEGRATION)("phase completion (#408)", () => {
	it("completes a phase with no tasks and keeps the planned dates", async () => {
		const p = await phase(await project());
		const res = await request(app)
			.post(completePath(p.id))
			.send({ version: p.version, completedOn: "2026-12-14" });
		expect(res.status).toBe(200);
		expect(res.body).toMatchObject({
			completedOn: "2026-12-14",
			completionReason: null,
			startDate: "2026-12-01",
			endDate: "2026-12-10",
			version: p.version + 1,
		});
		expect(await row(p.id)).toMatchObject({
			on: "2026-12-14",
			s: "2026-12-01",
			e: "2026-12-10",
		});
		expect(mockPublishEvent).toHaveBeenCalledTimes(1);
	});

	it("takes today when no date is sent and needs no reason when all work is done", async () => {
		const pr = await project();
		const p = await phase(pr);
		await task(pr, p.id, "completed");
		await task(pr, p.id, "canceled");
		const res = await request(app)
			.post(completePath(p.id))
			.send({ version: p.version });
		expect(res.status).toBe(200);
		expect(res.body.completedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
	});

	it("asks for a reason while a Task is open, then stores it", async () => {
		const pr = await project();
		const p = await phase(pr);
		await task(pr, p.id, "backlog");
		const refused = await request(app)
			.post(completePath(p.id))
			.send({ version: p.version });
		expect(refused.status).toBe(400);
		expect(refused.body.fieldErrors.reason).toContain("1 open task");
		const blank = await request(app)
			.post(completePath(p.id))
			.send({ version: p.version, reason: "   " });
		expect(blank.status).toBe(400);
		expect((await row(p.id)).on).toBeNull();

		const ok = await request(app)
			.post(completePath(p.id))
			.send({ version: p.version, reason: " Scope moved to the next phase " });
		expect(ok.status).toBe(200);
		expect(ok.body.completionReason).toBe("Scope moved to the next phase");
		const [event] = await events("tracker_phase_completed");
		expect(event).toMatchObject({
			openTasks: 1,
			reason: "Scope moved to the next phase",
		});
	});

	it("does not count Subtasks, canceled or deleted Tasks as open work", async () => {
		const pr = await project();
		const p = await phase(pr);
		const parent = await task(pr, p.id, "canceled");
		await task(pr, p.id, "backlog", { parentId: parent });
		await task(pr, p.id, "canceled");
		await task(pr, p.id, "backlog", { deleted: true });
		const res = await request(app)
			.post(completePath(p.id))
			.send({ version: p.version });
		expect(res.status).toBe(200);
	});

	it("rejects a long reason, a bad or far-future date and a missing version", async () => {
		const p = await phase(await project());
		const send = (body: object) =>
			request(app).post(completePath(p.id)).send(body);
		expect(
			(await send({ version: p.version, reason: "x".repeat(501) })).status,
		).toBe(400);
		expect(
			(await send({ version: p.version, completedOn: "2026-02-31" })).status,
		).toBe(400);
		expect(
			(await send({ version: p.version, completedOn: "2999-01-01" })).status,
		).toBe(400);
		expect((await send({})).status).toBe(400);
		expect((await row(p.id)).on).toBeNull();
	});

	it("answers 409 for a stale version first, then for a completed phase", async () => {
		const p = await phase(await project());
		expect(
			(await request(app).post(completePath(p.id)).send({ version: 99 })).body
				.code,
		).toBe("version_conflict");
		await request(app)
			.post(completePath(p.id))
			.send({ version: p.version })
			.expect(200);
		const again = await request(app)
			.post(completePath(p.id))
			.send({ version: p.version + 1 });
		expect(again.status).toBe(409);
		expect(again.body.code).toBe("phase_completed");
		const stale = await request(app)
			.post(completePath(p.id))
			.send({ version: p.version });
		expect(stale.body.code).toBe("version_conflict");
	});

	it("reopens, clears the date and reason, and completes again", async () => {
		const pr = await project();
		const p = await phase(pr);
		await task(pr, p.id, "backlog");
		await request(app)
			.post(completePath(p.id))
			.send({
				version: p.version,
				completedOn: "2026-12-14",
				reason: "Moved on",
			})
			.expect(200);
		expect(
			(await request(app).post(reopenPath(p.id)).send({ version: 1 })).body
				.code,
		).toBe("version_conflict");
		const reopened = await request(app)
			.post(reopenPath(p.id))
			.send({ version: p.version + 1 });
		expect(reopened.status).toBe(200);
		expect(reopened.body).toMatchObject({
			completedOn: null,
			completionReason: null,
			endDate: "2026-12-10",
		});
		const notCompleted = await request(app)
			.post(reopenPath(p.id))
			.send({ version: p.version + 2 });
		expect(notCompleted.body.code).toBe("phase_not_completed");
		await request(app)
			.post(completePath(p.id))
			.send({ version: p.version + 2, reason: "Again" })
			.expect(200);
		expect(await events("tracker_phase_completed")).toHaveLength(2);
		const [reopen] = await events("tracker_phase_reopened");
		expect(reopen).toMatchObject({
			completedOn: "2026-12-14",
			reason: "Moved on",
		});
		expect(await events("tracker_phase_reopened")).toHaveLength(1);
	});

	it("keeps the completion when the phase is renamed", async () => {
		const p = await phase(await project());
		await request(app)
			.post(completePath(p.id))
			.send({ version: p.version, completedOn: "2026-12-14" })
			.expect(200);
		await request(app)
			.patch(`${ws()}/tracker/phases/${p.id}`)
			.send({ name: "Build 2", version: p.version + 1 })
			.expect(200);
		expect(await row(p.id)).toMatchObject({
			on: "2026-12-14",
			name: "Build 2",
		});
	});

	it("lets only managers complete or reopen, and hides foreign phases", async () => {
		const pr = await project();
		const p = await phase(pr);
		await pool.query(
			`INSERT INTO workspace_members (workspace_id, user_id, role)
       VALUES ($1, $2, 'member') ON CONFLICT DO NOTHING`,
			[fx.workspaceId, fx.outsider.id],
		);
		Object.assign(currentUser, fx.outsider);
		expect(
			(await request(app).post(completePath(p.id)).send({ version: p.version }))
				.status,
		).toBe(403);
		expect(
			(await request(app).post(reopenPath(p.id)).send({ version: p.version }))
				.status,
		).toBe(403);
		expect((await row(p.id)).on).toBeNull();
		Object.assign(currentUser, fx.member);
		expect(
			(await request(app).post(completePath(999999)).send({ version: 1 }))
				.status,
		).toBe(404);
	});

	it.each([
		["complete", completePath, null],
		["reopen", reopenPath, "2026-12-14"],
	] as const)("answers 404 to %s when the phase is deleted while it waits for the lock (#541)", async (_action, path, completedOn) => {
		const p = await phase(await project());
		await pool.query(
			"UPDATE tracker_phases SET completed_on = $2 WHERE id = $1",
			[p.id, completedOn],
		);
		const before = await row(p.id);
		const res = await during(
			[["SELECT 1 FROM tracker_phases WHERE id = $1 FOR UPDATE", [p.id]]],
			async () => request(app).post(path(p.id)).send({ version: p.version }),
			{
				after: [
					[
						"UPDATE tracker_phases SET deleted_at = now() WHERE id = $1",
						[p.id],
					],
				],
			},
		);
		expect(res.status).toBe(404);
		expect(await row(p.id)).toEqual(before);
		expect(await events("tracker_phase_completed")).toEqual([]);
		expect(await events("tracker_phase_reopened")).toEqual([]);
		expect(mockPublishEvent).not.toHaveBeenCalled();
	});
});
