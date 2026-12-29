// #409: sprint rows of a project against a real database.
// Run: RUN_INTEGRATION=1 npm run test --workspace=server -- src/modules/tracker/tracker-sprints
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

const BASE = 2600;
const PLAIN = {
	id: BASE * 10 + 5,
	username: "sprintplain",
	displayName: "Pia",
};
const app = express();
app.use(express.json());
app.use(cookieParser());
app.use("/api", api);
app.use(createErrorHandler());

let fx: CollabFixture;
let projectId: number;

const listPath = (project: number | string = projectId, ws = BASE) =>
	`/api/workspaces/${ws}/tracker/projects/${project}/sprints`;
const sprintPath = (id: number | string, ws = BASE) =>
	`/api/workspaces/${ws}/tracker/sprints/${id}`;
const create = (body: object = {}, project = projectId) =>
	request(app).post(listPath(project)).send(body);
const edit = (id: number, body: object) =>
	request(app).patch(sprintPath(id)).send(body);
const remove = (id: number, version = 1) =>
	request(app).delete(sprintPath(id)).send({ version });

async function insertProject(
	name: string,
	{ ws = BASE, enabled = true, deleted = false } = {},
) {
	const { rows } = await pool.query(
		`INSERT INTO tracker_projects
       (workspace_id, name, position, sprints_enabled, deleted_at)
     VALUES ($1, $2, 1000, $3, $4) RETURNING id`,
		[ws, name, enabled, deleted ? new Date() : null],
	);
	return rows[0].id as number;
}

/** A sprint in any state; starting and ending have no endpoint yet. */
async function insertSprint(
	number: number,
	started: string | null = null,
	ended: string | null = null,
	project = projectId,
) {
	const { rows } = await pool.query(
		`INSERT INTO tracker_sprints
       (project_id, number, name, start_date, end_date, started_at, ended_at)
     VALUES ($1, $2, $3, '2026-12-01', '2026-12-14', $4, $5) RETURNING id`,
		[project, number, `Sprint ${number}`, started, ended],
	);
	return rows[0].id as number;
}

const setPlanning = (enabled: boolean) =>
	pool.query("UPDATE tracker_projects SET sprints_enabled = $2 WHERE id = $1", [
		projectId,
		enabled,
	]);

async function sprintEvents() {
	const { rows } = await pool.query(
		`SELECT event_type, actor_id, payload FROM card_events
     WHERE workspace_id = $1 AND event_type LIKE 'tracker_sprint_%' ORDER BY id`,
		[BASE],
	);
	return rows;
}

const storedSprints = async () =>
	(
		await pool.query(
			"SELECT * FROM tracker_sprints WHERE project_id = $1 ORDER BY id",
			[projectId],
		)
	).rows;

/** Runs a refused request and proves that it left no trace. */
async function expectRefused(
	run: () => PromiseLike<request.Response>,
	status: number,
	code?: string,
) {
	const before = [await storedSprints(), await sprintEvents()];
	mockPublishEvent.mockClear();
	const res = await run();
	expect(res.status).toBe(status);
	expect(typeof res.body.error).toBe("string");
	if (code) expect(res.body.code).toBe(code);
	expect([await storedSprints(), await sprintEvents()]).toEqual(before);
	expect(mockPublishEvent).not.toHaveBeenCalled();
}

const actAs = (user: typeof currentUser) => Object.assign(currentUser, user);

const dropProjects = () =>
	pool.query("DELETE FROM tracker_projects WHERE workspace_id IN ($1, $2)", [
		BASE,
		BASE + 1,
	]);

beforeEach(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	fx = await setupCollabFixture(BASE);
	await dropProjects();
	await pool.query(
		`INSERT INTO users (id, username, display_name, password_hash)
     VALUES ($1, $2, $3, 'hashed') ON CONFLICT (id) DO NOTHING`,
		[PLAIN.id, PLAIN.username, PLAIN.displayName],
	);
	await pool.query(
		`INSERT INTO workspace_members (workspace_id, user_id, role)
     VALUES ($1, $2, 'member') ON CONFLICT (workspace_id, user_id) DO NOTHING`,
		[BASE, PLAIN.id],
	);
	projectId = await insertProject("Release");
	actAs(fx.member);
	vi.clearAllMocks();
});

afterAll(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await dropProjects();
	await dropCollabWorkspaces(BASE);
	await pool.query("DELETE FROM users WHERE id = $1", [PLAIN.id]);
});

describe.skipIf(!process.env.RUN_INTEGRATION)("project sprints API", () => {
	it("names a sprint after its number and never reuses one (S1.1, S1.2)", async () => {
		await create().expect(201);
		await create({ name: "  " }).expect(201);
		const third = await create({ name: " Launch ", goal: " Ship it " });
		expect(third.body).toMatchObject({ number: 3, name: "Launch" });
		await remove(third.body.id).expect(204);

		const fourth = await create();
		expect(fourth.status).toBe(201);
		expect(fourth.body).toEqual({
			id: expect.any(Number),
			projectId,
			number: 4,
			name: "Sprint 4",
			goal: "",
			startDate: null,
			endDate: null,
			startedAt: null,
			endedAt: null,
			timeZone: null,
			state: "planned",
			overdue: false,
			version: 1,
		});
		const list = await request(app).get(listPath()).expect(200);
		expect(list.body.sprints.map((s: { name: string }) => s.name)).toEqual([
			"Sprint 1",
			"Sprint 2",
			"Sprint 4",
		]);
	});

	it("gives two sprints created at once different numbers", async () => {
		const made = await Promise.all([1, 2, 3, 4].map(() => create()));
		expect(made.map((res) => res.status)).toEqual([201, 201, 201, 201]);
		expect(made.map((res) => res.body.number).sort()).toEqual([1, 2, 3, 4]);
	});

	it("records and announces each change once", async () => {
		const { body: sprint } = await create({ goal: "Ship" });
		await edit(sprint.id, { version: 1, goal: "Ship more" }).expect(200);
		await remove(sprint.id, 2).expect(204);
		expect(
			(await sprintEvents()).map((e) => [e.event_type, e.actor_id]),
		).toEqual([
			["tracker_sprint_created", fx.member.id],
			["tracker_sprint_updated", fx.member.id],
			["tracker_sprint_deleted", fx.member.id],
		]);
		expect((await sprintEvents())[1].payload).toEqual({
			sprintId: sprint.id,
			projectId,
			name: "Sprint 1",
			changed: ["goal"],
		});
		expect(mockPublishEvent).toHaveBeenCalledTimes(3);
		expect(mockPublishEvent).toHaveBeenCalledWith(
			BASE,
			expect.objectContaining({ type: "tracker.project.updated" }),
		);
	});

	it("edits a planned sprint within the limits (S1.3)", async () => {
		const { id } = (await create()).body;
		const saved = await edit(id, {
			version: 1,
			name: "n".repeat(200),
			goal: "g".repeat(1000),
			startDate: "2026-12-28",
			endDate: "2027-01-08",
		});
		expect(saved.status).toBe(200);
		expect(saved.body).toMatchObject({
			startDate: "2026-12-28",
			endDate: "2027-01-08",
			version: 2,
		});
		for (const bad of [
			{ name: "n".repeat(201) },
			{ name: "  " },
			{ goal: "g".repeat(1001) },
			{ endDate: "2026-12-27" },
			{ startDate: "2027-01-09" },
			{ startDate: "2026-02-30" },
			{},
		]) {
			await expectRefused(() => edit(id, { version: 2, ...bad }), 400);
		}
		await expectRefused(() => edit(id, { name: "No version" }), 400);
		const cleared = await edit(id, {
			version: 2,
			startDate: null,
			endDate: null,
		});
		expect(cleared.body).toMatchObject({ startDate: null, endDate: null });
	});

	it("refuses a new sprint with bad fields", async () => {
		for (const bad of [
			{ name: "n".repeat(201) },
			{ goal: "g".repeat(1001) },
			{ startDate: "2026-12-20", endDate: "2026-12-19" },
		]) {
			await expectRefused(() => create(bad), 400);
		}
	});

	it("writes nothing when an edit changes nothing", async () => {
		const { id } = (await create({ goal: "Ship" })).body;
		const before = await sprintEvents();
		mockPublishEvent.mockClear();
		const res = await edit(id, { version: 1, goal: "Ship", startDate: null });
		expect(res.status).toBe(200);
		expect(res.body.version).toBe(1);
		expect(await sprintEvents()).toEqual(before);
		expect(mockPublishEvent).not.toHaveBeenCalled();
	});

	it("limits the dates of a running sprint (S1.4)", async () => {
		const id = await insertSprint(1, "2026-12-01T08:00:00Z");
		for (const bad of [
			{ startDate: "2026-12-02" },
			{ startDate: null },
			{ endDate: null },
			{ endDate: "2026-11-30" },
		]) {
			await expectRefused(() => edit(id, { version: 1, ...bad }), 400);
		}
		const saved = await edit(id, {
			version: 1,
			name: "Hardening",
			startDate: "2026-12-01",
			endDate: "2026-12-02",
		});
		expect(saved.status).toBe(200);
		expect(saved.body).toMatchObject({
			name: "Hardening",
			endDate: "2026-12-02",
			state: "running",
			overdue: true,
		});
		await expectRefused(() => remove(id, 2), 409, "sprint_running");
	});

	it("never changes an ended sprint (S1.5)", async () => {
		const id = await insertSprint(
			1,
			"2026-12-01T08:00:00Z",
			"2026-12-10T08:00:00Z",
		);
		// The state is reported before a stale version.
		for (const version of [1, 7]) {
			await expectRefused(
				() => edit(id, { version, goal: "Rewrite" }),
				409,
				"sprint_ended",
			);
			await expectRefused(() => remove(id, version), 409, "sprint_ended");
		}
	});

	it("deletes a planned sprint (S1.6)", async () => {
		const { id } = (await create()).body;
		await remove(id).expect(204);
		expect((await request(app).get(listPath())).body.sprints).toEqual([]);
		await expectRefused(() => remove(id), 404);
		await expectRefused(() => edit(id, { version: 1, goal: "x" }), 404);
	});

	it("lets only managers change sprints (S1.7)", async () => {
		const { id } = (await create()).body;
		actAs(PLAIN);
		await request(app).get(listPath()).expect(200);
		await expectRefused(() => create(), 403);
		await expectRefused(() => edit(id, { version: 1, goal: "x" }), 403);
		await expectRefused(() => remove(id), 403);
		await setPlanning(false);
		await expectRefused(() => create(), 403);
		await setPlanning(true);

		await pool.query(
			`INSERT INTO tracker_project_managers (project_id, workspace_id, user_id)
       VALUES ($1, $2, $3)`,
			[projectId, BASE, PLAIN.id],
		);
		await edit(id, { version: 1, goal: "Mine" }).expect(200);
	});

	it("keeps the first of two edits (S1.8)", async () => {
		const { id } = (await create()).body;
		const both = await Promise.all(
			["One", "Two"].map((goal) => edit(id, { version: 1, goal })),
		);
		expect(both.map((res) => res.status).sort()).toEqual([200, 409]);
		const kept = both.find((res) => res.status === 200)!.body.goal;
		expect((await storedSprints())[0].goal).toBe(kept);
		await expectRefused(() => remove(id, 1), 409, "version_conflict");
	});

	it("hides projects and sprints of others (S1.9)", async () => {
		const foreign = await insertProject("Theirs", { ws: BASE + 1 });
		const gone = await insertProject("Gone", { deleted: true });
		for (const project of [foreign, gone, 999_999_999]) {
			await expectRefused(() => request(app).get(listPath(project)), 404);
			await expectRefused(() => create({}, project), 404);
		}
		for (const project of [foreign, gone]) {
			const id = await insertSprint(1, null, null, project);
			await expectRefused(() => edit(id, { version: 1, goal: "x" }), 404);
			await expectRefused(() => remove(id), 404);
		}
		for (const id of ["abc", "0", "99999999999"]) {
			await expectRefused(() => request(app).get(listPath(id)), 400);
			await expectRefused(
				() => request(app).delete(sprintPath(id)).send({ version: 1 }),
				400,
			);
		}
	});

	it("refuses changes and shows only history while off (S1.10)", async () => {
		const { id } = (await create()).body;
		const ended = await insertSprint(
			2,
			"2026-12-01T08:00:00Z",
			"2026-12-10T08:00:00Z",
		);
		await setPlanning(false);
		await expectRefused(() => create(), 409, "sprints_off");
		await expectRefused(
			() => edit(id, { version: 1, goal: "x" }),
			409,
			"sprints_off",
		);
		await expectRefused(() => remove(id), 409, "sprints_off");
		const list = await request(app).get(listPath()).expect(200);
		expect(list.body.sprints.map((s: { id: number }) => s.id)).toEqual([ended]);
	});

	it("lists running, then planned, then the latest ended first", async () => {
		await insertSprint(1, "2026-11-01T08:00:00Z", "2026-11-10T08:00:00Z");
		await insertSprint(2, "2026-11-11T08:00:00Z", "2026-11-20T08:00:00Z");
		await insertSprint(3);
		await insertSprint(4, "2026-12-01T08:00:00Z");
		await insertSprint(5);
		const { body } = await request(app).get(listPath()).expect(200);
		expect(
			body.sprints.map((s: { number: number; state: string }) => [
				s.number,
				s.state,
			]),
		).toEqual([
			[4, "running"],
			[3, "planned"],
			[5, "planned"],
			[2, "ended"],
			[1, "ended"],
		]);
	});

	it("lists the workspace's running and planned sprints by project (S7.2)", async () => {
		const list = async (ws = BASE) =>
			request(app).get(`/api/workspaces/${ws}/tracker/sprints`);
		const [alpha, off, gone, foreign] = [
			await insertProject("Alpha"),
			await insertProject("Off", { enabled: false }),
			await insertProject("Gone", { deleted: true }),
			await insertProject("Foreign", { ws: BASE + 1 }),
		];
		await pool.query(
			"UPDATE tracker_projects SET name = 'Beta' WHERE id = $1",
			[projectId],
		);
		const day = "2026-12-01T00:00:00Z";
		const [planned, running] = [
			await insertSprint(1),
			await insertSprint(2, day),
		];
		await insertSprint(3, day, day);
		await pool.query(
			"UPDATE tracker_sprints SET deleted_at = now() WHERE id = $1",
			[await insertSprint(4)],
		);
		const first = await insertSprint(9, null, null, alpha);
		for (const project of [off, gone, foreign])
			await insertSprint(1, null, null, project);

		const res = await list();
		expect(res.status).toBe(200);
		expect(res.body).toEqual({
			sprints: [
				{ id: first, name: "Sprint 9", projectName: "Alpha" },
				{ id: running, name: "Sprint 2", projectName: "Beta" },
				{ id: planned, name: "Sprint 1", projectName: "Beta" },
			],
		});
		// Someone who is not a member does not learn that the workspace exists.
		expect((await list(BASE + 1)).status).toBe(404);
	});

	it("keeps impossible sprints out of the database", async () => {
		await insertSprint(1, "2026-12-01T08:00:00Z");
		await expect(insertSprint(2, "2026-12-02T08:00:00Z")).rejects.toMatchObject(
			{ code: "23505" },
		);
		await expect(
			insertSprint(3, null, "2026-12-02T08:00:00Z"),
		).rejects.toMatchObject({ code: "23514" });
		for (const change of [
			"deleted_at = now()",
			"end_date = NULL",
			"end_date = '2026-11-01'",
			"name = ''",
		]) {
			await expect(
				pool.query(
					`UPDATE tracker_sprints SET ${change} WHERE project_id = $1`,
					[projectId],
				),
			).rejects.toMatchObject({ code: "23514" });
		}
	});
});
