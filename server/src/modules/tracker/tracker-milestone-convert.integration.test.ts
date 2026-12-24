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

const BASE = 2500;
const app = express();
app.use(express.json());
app.use(cookieParser());
app.use("/api", api);
app.use(createErrorHandler());

let fx: CollabFixture;
const ws = () => `/api/workspaces/${fx.workspaceId}`;
const convertPath = (projectId: number) =>
	`${ws()}/tracker/projects/${projectId}/milestones/convert`;

async function insertProject(name: string) {
	const { rows } = await pool.query(
		`INSERT INTO tracker_projects (workspace_id, name, position)
     VALUES ($1, $2, 1000) RETURNING id`,
		[fx.workspaceId, name],
	);
	return rows[0].id as number;
}
async function milestone(
	projectId: number,
	name: string,
	start: string,
	end = start,
) {
	const { rows } = await pool.query(
		`INSERT INTO tracker_milestones (workspace_id, project_id, name, start_date, end_date)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
		[fx.workspaceId, projectId, name, start, end],
	);
	return rows[0].id as number;
}
async function phase(projectId: number, name: string, position: number) {
	await pool.query(
		"INSERT INTO tracker_phases (project_id, name, position) VALUES ($1, $2, $3)",
		[projectId, name, position],
	);
}
async function phases(projectId: number) {
	const { rows } = await pool.query(
		`SELECT name, to_char(start_date,'YYYY-MM-DD') AS s, to_char(end_date,'YYYY-MM-DD') AS e,
            position, source_milestone_id AS src
     FROM tracker_phases WHERE project_id = $1 AND deleted_at IS NULL ORDER BY position`,
		[projectId],
	);
	return rows;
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
			await pool.query("DELETE FROM tracker_projects WHERE workspace_id = $1", [
				w,
			]);
		}
		await dropCollabWorkspaces(BASE);
	}
});

describe.skipIf(!process.env.RUN_INTEGRATION)("milestone conversion", () => {
	it("converts after existing phases in date order and is idempotent", async () => {
		const p = await insertProject("Launch");
		await phase(p, "Build", 1000);
		await milestone(p, "GA", "2026-12-18", "2026-12-20");
		await milestone(p, "Beta", "2026-12-08");

		const res = await request(app).post(convertPath(p)).send({});
		expect(res.status).toBe(201);
		expect(res.body.phases).toHaveLength(2);
		const rows = await phases(p);
		expect(rows.map((r) => [r.name, r.s, r.e])).toEqual([
			["Build", null, null],
			["Beta", "2026-12-08", "2026-12-08"],
			["GA", "2026-12-18", "2026-12-20"],
		]);
		expect(rows[1].position).toBeGreaterThan(rows[0].position);
		expect(rows[2].position).toBeGreaterThan(rows[1].position);
		expect(mockPublishEvent).toHaveBeenCalledTimes(1);

		const again = await request(app).post(convertPath(p)).send({});
		expect(again.status).toBe(201);
		expect(again.body.phases).toEqual([]);
		expect(await phases(p)).toHaveLength(3);
		expect(mockPublishEvent).toHaveBeenCalledTimes(1);

		const { rows: tbl } = await pool.query(
			"SELECT count(*)::int AS n FROM tracker_milestones WHERE project_id = $1",
			[p],
		);
		expect(tbl[0].n).toBe(2);
	});

	it("lists converted state and keeps renamed or deleted phases from duplicating", async () => {
		const p = await insertProject("Launch");
		const m = await milestone(p, "Beta", "2026-12-08");
		await request(app).post(convertPath(p)).send({}).expect(201);
		await pool.query(
			"UPDATE tracker_phases SET name = 'Renamed', deleted_at = now() WHERE source_milestone_id = $1",
			[m],
		);
		const list = await request(app).get(
			`${ws()}/tracker/projects/${p}/milestones`,
		);
		expect(list.body.milestones[0].converted).toBe(true);
		const again = await request(app).post(convertPath(p)).send({});
		expect(again.body.phases).toEqual([]);
		const { rows } = await pool.query(
			"SELECT count(*)::int AS n FROM tracker_phases WHERE project_id = $1",
			[p],
		);
		expect(rows[0].n).toBe(1);
	});

	it("reports a name clash, creates nothing, then accepts a rename", async () => {
		const p = await insertProject("Launch");
		await phase(p, "Beta", 1000);
		const m = await milestone(p, "beta", "2026-12-08");
		const ok = await milestone(p, "GA", "2026-12-18");

		const clash = await request(app).post(convertPath(p)).send({});
		expect(clash.status).toBe(409);
		expect(clash.body.code).toBe("name_conflict");
		expect(clash.body.conflicts).toEqual([{ milestoneId: m, name: "beta" }]);
		expect(await phases(p)).toHaveLength(1);

		const renamed = await request(app)
			.post(convertPath(p))
			.send({ milestones: [{ id: m, name: "Beta release" }, { id: ok }] });
		expect(renamed.status).toBe(201);
		expect((await phases(p)).map((r) => r.name)).toEqual([
			"Beta",
			"Beta release",
			"GA",
		]);
	});

	it("flags milestones that share a name with each other", async () => {
		const p = await insertProject("Launch");
		const a = await milestone(p, "Go", "2026-12-08");
		const b = await milestone(p, "GO", "2026-12-09");
		const res = await request(app).post(convertPath(p)).send({});
		expect(res.status).toBe(409);
		expect(
			res.body.conflicts.map((c: { milestoneId: number }) => c.milestoneId),
		).toEqual([a, b]);
		expect(await phases(p)).toHaveLength(0);
	});

	it("converts only the chosen milestones and rejects foreign ids", async () => {
		const p = await insertProject("Launch");
		const other = await insertProject("Other");
		const a = await milestone(p, "A", "2026-12-08");
		await milestone(p, "B", "2026-12-09");
		const foreign = await milestone(other, "C", "2026-12-10");
		const bad = await request(app)
			.post(convertPath(p))
			.send({ milestones: [{ id: foreign }] });
		expect(bad.status).toBe(404);
		await request(app)
			.post(convertPath(p))
			.send({ milestones: [{ id: a }] })
			.expect(201);
		expect((await phases(p)).map((r) => r.name)).toEqual(["A"]);
	});

	it("lets only managers convert", async () => {
		const p = await insertProject("Launch");
		await milestone(p, "A", "2026-12-08");
		await pool.query(
			`INSERT INTO workspace_members (workspace_id, user_id, role)
       VALUES ($1, $2, 'member') ON CONFLICT DO NOTHING`,
			[fx.workspaceId, fx.outsider.id],
		);
		Object.assign(currentUser, fx.outsider);
		const res = await request(app).post(convertPath(p)).send({});
		expect(res.status).toBe(403);
		expect(await phases(p)).toHaveLength(0);
	});

	it("keeps the phase when its milestone is deleted", async () => {
		const p = await insertProject("Launch");
		const m = await milestone(p, "A", "2026-12-08");
		await request(app).post(convertPath(p)).send({}).expect(201);
		await pool.query("DELETE FROM tracker_milestones WHERE id = $1", [m]);
		const rows = await phases(p);
		expect(rows).toHaveLength(1);
		expect(rows[0].src).toBeNull();
	});

	it("accepts a one-day phase and a phase with no tasks (AC1)", async () => {
		const p = await insertProject("Launch");
		const day = await request(app)
			.post(`${ws()}/tracker/projects/${p}/phases`)
			.send({ name: "Freeze", startDate: "2026-12-10", endDate: "2026-12-10" });
		expect(day.status).toBe(201);
		const { rows: stored } = await pool.query(
			"SELECT to_char(start_date,'YYYY-MM-DD') AS s, to_char(end_date,'YYYY-MM-DD') AS e FROM tracker_phases WHERE id = $1",
			[day.body.id],
		);
		expect([stored[0].s, stored[0].e]).toEqual(["2026-12-10", "2026-12-10"]);
		const span = await request(app)
			.post(`${ws()}/tracker/projects/${p}/phases`)
			.send({ name: "Build", startDate: "2026-12-01", endDate: "2026-12-09" });
		expect(span.status).toBe(201);
		const { rows } = await pool.query(
			"SELECT count(*)::int AS n FROM cards WHERE phase_id = ANY($1)",
			[[day.body.id, span.body.id]],
		);
		expect(rows[0].n).toBe(0);
	});
});
