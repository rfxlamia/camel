// server/src/modules/tracker/tracker-baselines.integration.test.ts
// Requires PostgreSQL. Gated: RUN_INTEGRATION=1
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-baselines.integration.test.ts
// Project baselines (#412): what a snapshot holds, that it never changes, and
// who may save and read it.
import "dotenv/config";
import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const { currentUser, mockPublishEvent } = vi.hoisted(() => ({
	currentUser: { id: 0, username: "", displayName: "" },
	mockPublishEvent: vi.fn(),
}));

vi.mock("../../db/redis.js", () => ({
	getRedisClient: vi.fn(),
	connectRedis: vi.fn(),
}));

vi.mock("../../realtime.js", () => ({
	publishEvent: mockPublishEvent,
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
			req.user = { ...currentUser };
			next();
		},
	};
});

import { seedTrackerVocabulary } from "../../core/tracker-vocabulary-seed.js";
import { db } from "../../db/kysely.js";
import { pool } from "../../db/pool.js";
import { createErrorHandler } from "../../middleware/error-handler.js";
import { api } from "../../routes.js";

const WORKSPACE_ID = 74120; // Isolated from every other integration test.
const OTHER_WORKSPACE_ID = 74121;
const user = (id: number, name: string) => ({
	id,
	username: `base-${name}`,
	displayName: `Base ${name}`,
});
const USERS = {
	owner: user(74122, "owner"),
	admin: user(74123, "admin"),
	manager: user(74124, "manager"),
	"another project's manager": user(74125, "other"),
	member: user(74126, "member"),
	outsider: user(74127, "outsider"),
};
type Who = keyof typeof USERS;

const BASE = `/api/workspaces/${WORKSPACE_ID}/tracker/projects`;

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use("/api", api);
app.use(createErrorHandler());

async function q<T = any>(text: string, params: unknown[] = []): Promise<T[]> {
	return (await pool.query(text, params)).rows as T[];
}

const insertedId = async (text: string, params: unknown[]) =>
	(await q<{ id: number }>(`${text} RETURNING id`, params))[0]!.id;

function actAs(who: Who) {
	Object.assign(currentUser, USERS[who]);
}

async function cleanup() {
	for (const workspaceId of [WORKSPACE_ID, OTHER_WORKSPACE_ID]) {
		for (const table of [
			"card_events",
			"cards",
			"tracker_projects",
			"columns",
			"tracker_vocabularies",
		]) {
			await q(`DELETE FROM ${table} WHERE workspace_id = $1`, [workspaceId]);
		}
		await q("DELETE FROM workspaces WHERE id = $1", [workspaceId]);
	}
	await q("DELETE FROM users WHERE id = ANY($1)", [
		Object.values(USERS).map((u) => u.id),
	]);
}

let projectId: number;
let otherProjectId: number;

const insertProject = (name: string) =>
	insertedId(
		"INSERT INTO tracker_projects (workspace_id, name, position) VALUES ($1, $2, 1024)",
		[WORKSPACE_ID, name],
	);

const appoint = (project: number, who: Who) =>
	q(
		"INSERT INTO tracker_project_managers (workspace_id, project_id, user_id) VALUES ($1, $2, $3)",
		[WORKSPACE_ID, project, USERS[who].id],
	);

async function setup() {
	await cleanup();
	for (const u of Object.values(USERS)) {
		await q(
			"INSERT INTO users (id, username, display_name, password_hash) VALUES ($1, $2, $3, 'hashed')",
			[u.id, u.username, u.displayName],
		);
	}
	for (const [id, name] of [
		[WORKSPACE_ID, "Base Line"],
		[OTHER_WORKSPACE_ID, "Elsewhere"],
	]) {
		await q(
			"INSERT INTO workspaces (id, name, owner_user_id, is_personal) VALUES ($1, $2, $3, false)",
			[id, name, USERS.owner.id],
		);
		await q(
			"INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'owner')",
			[id, USERS.owner.id],
		);
	}
	for (const who of [
		"admin",
		"manager",
		"another project's manager",
		"member",
	] as const) {
		await q(
			"INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, $3)",
			[WORKSPACE_ID, USERS[who].id, who === "admin" ? "admin" : "member"],
		);
	}
	await seedTrackerVocabulary(db, WORKSPACE_ID);
	projectId = await insertProject("Release");
	await appoint(projectId, "manager");
	otherProjectId = await insertProject("Support");
	await appoint(otherProjectId, "another project's manager");
	mockPublishEvent.mockReset();
	mockPublishEvent.mockResolvedValue(undefined);
	actAs("manager");
}

const statusId = async (where: string) =>
	(
		await q<{ id: number }>(
			`SELECT id FROM tracker_vocabularies WHERE workspace_id = $1 AND kind = 'status' AND ${where} ORDER BY position LIMIT 1`,
			[WORKSPACE_ID],
		)
	)[0]!.id;

let nextKey = 0;

async function insertPhase(
	name: string,
	start: string | null,
	end: string | null,
	position: number,
) {
	return insertedId(
		"INSERT INTO tracker_phases (project_id, name, start_date, end_date, position) VALUES ($1, $2, $3, $4, $5)",
		[projectId, name, start, end, position],
	);
}

async function insertTask(
	title: string,
	fields: Partial<{
		phase_id: number;
		start_date: string;
		end_date: string;
		due_date: string;
		column_id: number;
		status_id: number;
		item_type: string;
		parent_id: number;
		project_id: number | null;
		deleted_at: string;
	}> = {},
) {
	nextKey += 1;
	const row: Record<string, unknown> = {
		workspace_id: WORKSPACE_ID,
		project_id: projectId,
		title,
		position: nextKey * 1024,
		key_number: nextKey,
		status_id: await statusId("category IS DISTINCT FROM 'canceled'"),
		...fields,
	};
	const names = Object.keys(row);
	return insertedId(
		`INSERT INTO cards (${names.join(", ")}) VALUES (${names.map((_, i) => `$${i + 1}`).join(", ")})`,
		Object.values(row),
	);
}

const save = (name: unknown, project = projectId) =>
	request(app).post(`${BASE}/${project}/baselines`).send({ name });
const list = (project = projectId) =>
	request(app).get(`${BASE}/${project}/baselines`);
const read = (id: number, project = projectId) =>
	request(app).get(`${BASE}/${project}/baselines/${id}`);

async function saved(name: string) {
	const res = await save(name);
	expect(res.status).toBe(201);
	return (await read(res.body.id)).body;
}

const count = async () =>
	(
		await q<{ n: number }>(
			`SELECT (SELECT count(*) FROM tracker_baselines WHERE project_id = ANY($1))
				+ (SELECT count(*) FROM card_events WHERE workspace_id = $2) AS n`,
			[[projectId, otherProjectId], WORKSPACE_ID],
		)
	)[0]!.n;

/** A project with one of every kind of work a snapshot decides about. */
async function seedWork() {
	const column = await insertedId(
		"INSERT INTO columns (workspace_id, title, position) VALUES ($1, 'Doing', 1024)",
		[WORKSPACE_ID],
	);
	const build = await insertPhase("Build", "2026-12-01", "2026-12-20", 1024);
	const launch = await insertPhase("Launch", null, null, 2048);
	const span = await insertTask("Span", {
		phase_id: build,
		start_date: "2026-12-02",
		end_date: "2026-12-09",
		due_date: "2030-01-01", // ignored without a column
	});
	await insertTask("Undated", { phase_id: build });
	await insertTask("Start only", { start_date: "2026-12-03" });
	await insertTask("Board due only", {
		column_id: column,
		due_date: "2026-12-11",
	});
	await insertTask("Board reversed", {
		column_id: column,
		start_date: "2026-12-15",
		due_date: "2026-12-12",
		end_date: "2030-01-01", // ignored with a column
	});
	const custom = await insertedId(
		"INSERT INTO tracker_vocabularies (workspace_id, kind, name, position, colour) VALUES ($1, 'status', 'Waiting', 9000, 'neutral')",
		[WORKSPACE_ID],
	);
	await insertTask("Custom status", { status_id: custom });
	await insertTask("Canceled", {
		status_id: await statusId("category = 'canceled'"),
	});
	await insertTask("Subtask", {
		item_type: "subtask",
		parent_id: span,
		project_id: null,
	});
	await insertTask("Epic", { item_type: "epic" });
	await insertTask("Deleted", { deleted_at: "2026-12-01" });
	await insertTask("Elsewhere", { project_id: otherProjectId });
	return { build, launch, span };
}

describe.skipIf(!process.env.RUN_INTEGRATION)("project baselines", () => {
	beforeEach(async () => {
		await setup();
		nextKey = 0;
	});

	afterAll(async () => {
		await cleanup();
		await pool.end();
	});

	it("holds every live phase and Task with the dates the Timeline shows", async () => {
		const { build, launch } = await seedWork();

		const baseline = await saved("Kickoff");

		expect(baseline).toMatchObject({
			name: "Kickoff",
			savedBy: "Base manager",
			createdAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
		});
		expect(baseline.phases).toEqual([
			{
				id: build,
				name: "Build",
				startDate: "2026-12-01",
				endDate: "2026-12-20",
			},
			{ id: launch, name: "Launch", startDate: null, endDate: null },
		]);
		const task = (
			key: string,
			title: string,
			startDate: string | null = null,
			endDate: string | null = startDate,
			phaseId: number | null = null,
			canceled = false,
		) => ({
			id: expect.any(Number),
			key,
			title,
			phaseId,
			startDate,
			endDate,
			canceled,
		});
		expect(baseline.tasks).toEqual([
			task("BL-1", "Span", "2026-12-02", "2026-12-09", build),
			task("BL-2", "Undated", null, null, build),
			task("BL-3", "Start only", "2026-12-03"),
			task("BL-4", "Board due only", "2026-12-11"),
			task("BL-5", "Board reversed", "2026-12-12", "2026-12-15"),
			task("BL-6", "Custom status"),
			task("BL-7", "Canceled", null, null, null, true),
		]);
		expect(mockPublishEvent).toHaveBeenCalledWith(
			WORKSPACE_ID,
			expect.objectContaining({ type: "tracker.project.updated" }),
		);
		const [event] = await q(
			"SELECT event_type, payload FROM card_events WHERE workspace_id = $1",
			[WORKSPACE_ID],
		);
		expect(event).toEqual({
			event_type: "tracker_project_updated",
			payload: { projectId, name: "Release", baselineSaved: "Kickoff" },
		});
	});

	it("stores empty lists for an empty project", async () => {
		const baseline = await saved("Empty");
		expect(baseline.phases).toEqual([]);
		expect(baseline.tasks).toEqual([]);
	});

	it("never changes when the work it names is edited, moved or deleted", async () => {
		const { build, launch, span } = await seedWork();
		const before = await saved("Kickoff");

		await q(
			"UPDATE tracker_phases SET name = 'Renamed', start_date = '2027-01-01' WHERE id = $1",
			[build],
		);
		await q("UPDATE tracker_phases SET deleted_at = now() WHERE id = $1", [
			launch,
		]);
		await q(
			"UPDATE cards SET title = 'Renamed', project_id = $2, phase_id = NULL, end_date = '2027-02-02' WHERE id = $1",
			[span, otherProjectId],
		);
		await q(
			"DELETE FROM cards WHERE workspace_id = $1 AND title = 'Start only'",
			[WORKSPACE_ID],
		);
		await q("UPDATE workspaces SET name = 'Zed' WHERE id = $1", [WORKSPACE_ID]);

		expect((await read(before.id)).body).toEqual(before);
	});

	it("is refused any change in the database", async () => {
		const { id } = await saved("Kickoff");
		await expect(
			q("UPDATE tracker_baselines SET name = 'x' WHERE id = $1", [id]),
		).rejects.toThrow("cannot change");
		await expect(
			q("DELETE FROM tracker_baselines WHERE id = $1", [id]),
		).rejects.toThrow("cannot change");
		expect((await read(id)).body.name).toBe("Kickoff");
	});

	it.each([
		"project",
		"workspace",
	])("goes with a hard-deleted %s", async (what) => {
		const { id } = await saved("Kickoff");
		if (what === "project") {
			await q("DELETE FROM tracker_projects WHERE id = $1", [projectId]);
		} else {
			// The workspace goes while its project still exists, as on workspace delete.
			await q("DELETE FROM workspaces WHERE id = $1", [WORKSPACE_ID]);
		}
		expect(
			await q("SELECT 1 FROM tracker_projects WHERE id = $1", [projectId]),
		).toEqual([]);
		expect(
			await q("SELECT 1 FROM tracker_baselines WHERE id = $1", [id]),
		).toEqual([]);
	});

	it("lists several, newest first, and refuses a name already used", async () => {
		await saved("Kickoff");
		await saved("Replan");

		const taken = await save("  kickoff ");
		expect(taken.status).toBe(409);
		expect(taken.body).toEqual({
			error: "A baseline with this name already exists.",
			code: "name_taken",
		});
		const res = await list();
		expect(res.body.baselines).toEqual(
			["Replan", "Kickoff"].map((name) => ({
				id: expect.any(Number),
				name,
				createdAt: expect.any(String),
				savedBy: "Base manager",
			})),
		);
		expect((await save("Kickoff", otherProjectId)).status).toBe(403);
		actAs("owner");
		expect((await save("Kickoff", otherProjectId)).status).toBe(201);
	});

	it.each([
		"owner",
		"admin",
		"manager",
	] as const)("is saved by the %s", async (who) => {
		actAs(who);
		expect((await save("Kickoff")).status).toBe(201);
	});

	it.each([
		"member",
		"another project's manager",
	] as const)("is not saved by the %s, who can still read it", async (who) => {
		const { id } = await saved("Kickoff");
		const before = await count();
		mockPublishEvent.mockClear();
		actAs(who);

		const res = await save("Mine");
		expect(res.status).toBe(403);
		expect(res.body).toEqual({
			error:
				"Only Owners, Admins and this project's managers can save baselines.",
		});
		expect(await count()).toBe(before);
		expect(mockPublishEvent).not.toHaveBeenCalled();
		expect((await list()).body.baselines).toHaveLength(1);
		expect((await read(id)).status).toBe(200);
	});

	it("answers 404 outside the workspace, the project and a live project", async () => {
		const { id } = await saved("Kickoff");
		expect((await read(id, otherProjectId)).status).toBe(404);
		const elsewhere = `/api/workspaces/${OTHER_WORKSPACE_ID}/tracker/projects/${projectId}/baselines`;
		actAs("owner");
		expect((await request(app).get(elsewhere)).status).toBe(404);
		expect((await request(app).get(`${elsewhere}/${id}`)).status).toBe(404);
		expect(
			(await request(app).post(elsewhere).send({ name: "x" })).status,
		).toBe(404);
		actAs("outsider");
		expect((await list()).status).toBe(404);
		expect((await read(id)).status).toBe(404);
		expect((await save("x")).status).toBe(404);
		actAs("owner");
		await q("UPDATE tracker_projects SET deleted_at = now() WHERE id = $1", [
			projectId,
		]);
		expect((await list()).status).toBe(404);
		expect((await read(id)).status).toBe(404);
		expect((await save("x")).status).toBe(404);
	});

	it.each([
		undefined,
		"   ",
		"x".repeat(101),
	])("rejects the name %j", async (name) => {
		const res = await save(name);
		expect(res.status).toBe(400);
		expect(res.body.error).toMatch(/name/);
	});

	it("rejects ids that are not numbers", async () => {
		expect((await request(app).get(`${BASE}/x/baselines`)).status).toBe(400);
		expect(
			(await request(app).get(`${BASE}/${projectId}/baselines/x`)).status,
		).toBe(400);
	});
});
