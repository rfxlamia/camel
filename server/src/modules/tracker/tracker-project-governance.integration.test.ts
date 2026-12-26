// server/src/modules/tracker/tracker-project-governance.integration.test.ts
// Requires PostgreSQL. Gated: RUN_INTEGRATION=1
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-project-governance.integration.test.ts
// Who may delete a project and change its name, icon, phases and milestones
// (#473), and that a refused write changes nothing.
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
import { insertLegacyTask } from "./legacy-task.test-support.js";

const WORKSPACE_ID = 74730; // Isolated from every other integration test.
const user = (id: number, name: string) => ({
	id,
	username: `gov-${name}`,
	displayName: `Gov ${name}`,
});
const USERS = {
	owner: user(74731, "owner"),
	admin: user(74732, "admin"),
	manager: user(74733, "manager"),
	"another project's manager": user(74734, "other"),
	member: user(74735, "member"),
};
type Who = keyof typeof USERS;
const EVERYONE = Object.keys(USERS) as Who[];
const APPOINTERS: Who[] = ["owner", "admin"];
const MANAGERS: Who[] = [...APPOINTERS, "manager"];
const except = (allowed: Who[]) =>
	EVERYONE.filter((who) => !allowed.includes(who));

const BASE = `/api/workspaces/${WORKSPACE_ID}`;
const PROJECTS = `${BASE}/tracker/projects`;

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
	for (const table of [
		"card_events",
		"cards",
		"tracker_projects",
		"columns",
		"tracker_vocabularies",
	]) {
		await q(`DELETE FROM ${table} WHERE workspace_id = $1`, [WORKSPACE_ID]);
	}
	await q("DELETE FROM workspaces WHERE id = $1", [WORKSPACE_ID]);
	await q("DELETE FROM users WHERE id = ANY($1)", [
		Object.values(USERS).map((u) => u.id),
	]);
}

let projectId: number;

const insertProject = (name: string) =>
	insertedId(
		"INSERT INTO tracker_projects (workspace_id, name, icon, position) VALUES ($1, $2, 'rocket', 1024)",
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
	await q(
		"INSERT INTO workspaces (id, name, owner_user_id, is_personal) VALUES ($1, 'Governance', $2, false)",
		[WORKSPACE_ID, USERS.owner.id],
	);
	for (const who of EVERYONE) {
		await q(
			"INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, $3)",
			[
				WORKSPACE_ID,
				USERS[who].id,
				who === "owner" || who === "admin" ? who : "member",
			],
		);
	}
	await seedTrackerVocabulary(db, WORKSPACE_ID);
	projectId = await insertProject("Release");
	await appoint(projectId, "manager");
	await appoint(await insertProject("Support"), "another project's manager");
	mockPublishEvent.mockReset();
	mockPublishEvent.mockResolvedValue(undefined);
}

/** Every row a project write could touch. */
async function snapshot() {
	const inProject =
		"project_id IN (SELECT id FROM tracker_projects WHERE workspace_id = $1)";
	const rows: Record<string, unknown[]> = {};
	for (const [table, where] of [
		["tracker_projects", "workspace_id = $1"],
		["tracker_project_managers", inProject],
		["tracker_phases", inProject],
		["tracker_milestones", "workspace_id = $1"],
		["cards", "workspace_id = $1"],
		["card_events", "workspace_id = $1"],
	]) {
		rows[table!] = await q(
			`SELECT * FROM ${table} t WHERE ${where} ORDER BY t::text`,
			[WORKSPACE_ID],
		);
	}
	return rows;
}

/** Sends a write that must answer 403 with `error` and leave no trace. */
async function expectRefused(send: () => request.Test, error: string) {
	const before = await snapshot();
	const res = await send();
	expect(res.status).toBe(403);
	expect(res.body).toEqual({ error });
	expect(await snapshot()).toEqual(before);
	expect(mockPublishEvent).not.toHaveBeenCalled();
}

/**
 * Sends a write as the project's manager while another connection is removing
 * that manager, and commits the removal once the write waits for it.
 */
async function whileManagerIsRemoved(send: () => request.Test) {
	actAs("manager");
	const holder = await pool.connect();
	try {
		await holder.query("BEGIN");
		const pid = (await holder.query("SELECT pg_backend_pid() AS pid")).rows[0]
			.pid as number;
		await holder.query("SELECT id FROM workspaces WHERE id = $1 FOR UPDATE", [
			WORKSPACE_ID,
		]);
		await holder.query(
			"DELETE FROM tracker_project_managers WHERE project_id = $1",
			[projectId],
		);
		const pending = send().then((res) => res);
		await vi.waitFor(
			async () => {
				const [row] = await q<{ n: number }>(
					"SELECT count(*)::int AS n FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid))",
					[pid],
				);
				expect(row!.n).toBeGreaterThan(0);
			},
			{ timeout: 5000, interval: 25 },
		);
		await holder.query("COMMIT");
		return await pending;
	} finally {
		await holder.query("ROLLBACK");
		holder.release();
	}
}

describe.skipIf(!process.env.RUN_INTEGRATION)("project governance", () => {
	beforeEach(setup);

	afterAll(async () => {
		await cleanup();
		await pool.end();
	});

	describe("deleting a project", () => {
		const remove = (id = projectId) => request(app).delete(`${PROJECTS}/${id}`);

		it.each(APPOINTERS)("is open to the %s", async (who) => {
			actAs(who);
			expect((await remove()).status).toBe(204);
			const [row] = await q(
				"SELECT deleted_at FROM tracker_projects WHERE id = $1",
				[projectId],
			);
			expect(row.deleted_at).not.toBeNull();
		});

		it.each(except(APPOINTERS))("is refused for the %s", async (who) => {
			actAs(who);
			await expectRefused(
				() => remove(),
				"Only Owners and Admins can delete a project.",
			);
		});

		it("answers 404 to a member for a project that is not there", async () => {
			actAs("member");
			expect((await remove(2147483000)).status).toBe(404);
		});
	});

	describe("renaming a project and changing its icon", () => {
		const refusal =
			"Only Owners, Admins and this project's managers can rename this project or change its icon.";
		const patch = (body: object = {}, id = projectId) =>
			request(app)
				.patch(`${PROJECTS}/${id}`)
				.send({ name: "Launch", icon: "flag", version: 1, ...body });
		const unchanged = {
			name: "Release",
			icon: "rocket",
			version: 1,
			description: "Keep",
		};

		beforeEach(async () => {
			await q(
				"UPDATE tracker_projects SET description = 'Keep' WHERE id = $1",
				[projectId],
			);
		});

		const projectState = async () =>
			(
				await q(
					"SELECT name, icon, version, description FROM tracker_projects WHERE id = $1",
					[projectId],
				)
			)[0];

		const updateEvents = () =>
			q(
				"SELECT payload FROM card_events WHERE workspace_id = $1 AND event_type = 'tracker_project_updated' ORDER BY id",
				[WORKSPACE_ID],
			);

		it.each(MANAGERS)("is open to the %s", async (who) => {
			actAs(who);
			const res = await patch();
			expect(res.status).toBe(200);
			expect(res.body).toMatchObject({ name: "Launch", icon: "flag" });
		});

		it.each(except(MANAGERS))("is refused for the %s", async (who) => {
			actAs(who);
			await expectRefused(() => patch(), refusal);
			await expectRefused(() => patch({ version: 9 }), refusal);
		});

		it("answers 404 to a member for a project that is not there", async () => {
			actAs("member");
			await q("UPDATE tracker_projects SET deleted_at = now() WHERE id = $1", [
				projectId,
			]);
			expect((await patch()).status).toBe(404);
			expect((await patch({}, 2147483000)).status).toBe(404);
		});

		it("still answers 409 to a manager with an old version", async () => {
			actAs("manager");
			expect((await patch({ version: 9 })).status).toBe(409);
		});

		it("is refused when the manager was removed just before", async () => {
			const res = await whileManagerIsRemoved(() => patch());
			expect(res.status).toBe(403);
			const [row] = await q(
				"SELECT name, version FROM tracker_projects WHERE id = $1",
				[projectId],
			);
			expect(row).toEqual({ name: "Release", version: 1 });
		});

		it("stores a trimmed description and records it", async () => {
			actAs("manager");
			const res = await patch({ description: "  hi  " });
			expect(res.status).toBe(200);
			expect(res.body).toMatchObject({ description: "hi", version: 2 });
			expect(await projectState()).toEqual({
				name: "Launch",
				icon: "flag",
				version: 2,
				description: "hi",
			});
			const events = await updateEvents();
			expect(events).toHaveLength(1);
			expect(events[0].payload).toMatchObject({
				projectId,
				name: "Launch",
				icon: "flag",
				description: "hi",
			});
		});

		it("stores an empty description over the previous text", async () => {
			actAs("manager");
			const res = await patch({ description: "" });
			expect(res.status).toBe(200);
			expect(res.body.description).toBe("");
			expect(await projectState()).toMatchObject({ description: "" });
			const events = await updateEvents();
			expect(events).toHaveLength(1);
			expect(events[0].payload).toMatchObject({ description: "" });
		});

		it("leaves the stored description when the key is omitted", async () => {
			actAs("manager");
			const res = await patch();
			expect(res.status).toBe(200);
			expect(res.body.description).toBe("Keep");
			expect(await projectState()).toEqual({
				name: "Launch",
				icon: "flag",
				version: 2,
				description: "Keep",
			});
			const events = await updateEvents();
			expect(events).toHaveLength(1);
			expect(events[0].payload).not.toHaveProperty("description");
		});

		it.each(
			except(MANAGERS),
		)("does not change the description for the %s", async (who) => {
			actAs(who);
			await expectRefused(() => patch({ description: "Nope" }), refusal);
		});

		it("does not store a description on a stale version", async () => {
			actAs("manager");
			const res = await patch({ version: 9, description: "Nope" });
			expect(res.status).toBe(409);
			expect(await projectState()).toEqual(unchanged);
			expect(await updateEvents()).toEqual([]);
		});

		it.each([
			[
				"too long",
				"a".repeat(10001),
				"description must be 10000 characters or less",
			],
			["not a string", null, "description must be a string"],
		])("rejects a description that is %s and changes nothing", async (_label, description, error) => {
			actAs("manager");
			const res = await patch({ description });
			expect(res.status).toBe(400);
			expect(res.body.error).toBe(error);
			expect(await projectState()).toEqual(unchanged);
			expect(await updateEvents()).toEqual([]);
		});
	});

	const PHASE_REFUSAL =
		"Only Owners, Admins and this project's managers can change this project's phases.";

	const insertPhase = (name: string) =>
		insertedId(
			"INSERT INTO tracker_phases (project_id, name, position) VALUES ($1, $2, 1024)",
			[projectId, name],
		);

	const insertColumn = () =>
		insertedId(
			"INSERT INTO columns (workspace_id, title, position, status_role) VALUES ($1, 'Backlog', 1024, 'backlog')",
			[WORKSPACE_ID],
		);

	const insertBoardCard = (columnId: number, phaseId: number | null) =>
		insertedId(
			`INSERT INTO cards (workspace_id, column_id, title, position, project_id, phase_id, status_id)
			 VALUES ($1, $2, 'Board card', 1024, $3, $4,
				(SELECT id FROM tracker_vocabularies WHERE workspace_id = $1 AND kind = 'status' ORDER BY position LIMIT 1))`,
			[WORKSPACE_ID, columnId, phaseId === null ? null : projectId, phaseId],
		);

	describe("phases", () => {
		let phaseId: number;
		const create = (id = projectId) =>
			request(app).post(`${PROJECTS}/${id}/phases`).send({ name: "Launch" });
		const edit = (body: object = {}, id = phaseId) =>
			request(app)
				.patch(`${BASE}/tracker/phases/${id}`)
				.send({
					name: "Built",
					startDate: "2026-12-01",
					endDate: "2026-12-05",
					version: 1,
					...body,
				});
		const remove = (id = phaseId) =>
			request(app).delete(`${BASE}/tracker/phases/${id}`);

		beforeEach(async () => {
			phaseId = await insertPhase("Build");
			await insertBoardCard(await insertColumn(), phaseId);
			actAs("owner");
			const item = await request(app)
				.post(`${BASE}/work-items`)
				.send({ title: "Task", projectId, phaseId });
			expect(item.status).toBe(201);
			mockPublishEvent.mockClear();
		});

		it.each(
			MANAGERS,
		)("can be added, edited and deleted by the %s", async (who) => {
			actAs(who);
			expect((await create()).status).toBe(201);
			const edited = await edit();
			expect(edited.status).toBe(200);
			expect(edited.body.name).toBe("Built");
			expect(
				await q(
					"SELECT start_date::text, end_date::text FROM tracker_phases WHERE id = $1",
					[phaseId],
				),
			).toEqual([{ start_date: "2026-12-01", end_date: "2026-12-05" }]);
			expect((await remove()).status).toBe(204);
			const names = await q(
				"SELECT name FROM tracker_phases WHERE project_id = $1 AND deleted_at IS NULL",
				[projectId],
			);
			expect(names).toEqual([{ name: "Launch" }]);
		});

		it.each(except(MANAGERS))("refuse every change by the %s", async (who) => {
			actAs(who);
			await expectRefused(() => create(), PHASE_REFUSAL);
			await expectRefused(() => edit(), PHASE_REFUSAL);
			await expectRefused(() => edit({ version: 9 }), PHASE_REFUSAL);
			await expectRefused(() => remove(), PHASE_REFUSAL);
		});

		it("answer 409 to a manager with an old version", async () => {
			actAs("manager");
			expect((await edit({ version: 9 })).status).toBe(409);
		});

		it("answer 404 to a member when the phase or project is gone", async () => {
			actAs("member");
			const gone = 2147483000;
			expect((await create(gone)).status).toBe(404);
			expect((await edit({}, gone)).status).toBe(404);
			expect((await remove(gone)).status).toBe(404);
			await q("UPDATE tracker_projects SET deleted_at = now() WHERE id = $1", [
				projectId,
			]);
			expect((await create()).status).toBe(404);
			expect((await edit()).status).toBe(404);
			expect((await remove()).status).toBe(404);
		});

		it.each([
			["added", () => create()],
			["edited", () => edit()],
			["deleted", () => remove()],
		])("cannot be %s by a manager who was removed just before", async (_what, send) => {
			const phases = () =>
				q("SELECT * FROM tracker_phases WHERE project_id = $1", [projectId]);
			const before = await phases();
			const res = await whileManagerIsRemoved(send);
			expect(res.status).toBe(403);
			expect(await phases()).toEqual(before);
		});
	});

	describe("completing, reopening and converting phases, and their order (#408)", () => {
		const completeRefusal =
			"Only Owners, Admins and this project's managers can complete or reopen this project's phases.";
		const convertRefusal =
			"Only Owners, Admins and this project's managers can convert this project's milestones.";
		const complete = (id: number, version = 1) =>
			request(app)
				.post(`${BASE}/tracker/phases/${id}/complete`)
				.send({ version, reason: "Moved on", completedOn: "2026-12-14" });
		const reopen = (id: number, version = 1) =>
			request(app)
				.post(`${BASE}/tracker/phases/${id}/reopen`)
				.send({ version });
		const convert = () =>
			request(app).post(`${PROJECTS}/${projectId}/milestones/convert`).send({});
		const insertPhase = (name: string, position = 1024) =>
			insertedId(
				"INSERT INTO tracker_phases (project_id, name, position) VALUES ($1, $2, $3)",
				[projectId, name, position],
			);
		const insertMilestone = (name: string) =>
			q(
				"INSERT INTO tracker_milestones (workspace_id, project_id, name, start_date, end_date) VALUES ($1, $2, $3, '2026-12-20', '2026-12-20')",
				[WORKSPACE_ID, projectId, name],
			);
		const order = async () =>
			(
				await q<{ name: string; position: number }>(
					"SELECT name, position FROM tracker_phases WHERE project_id = $1 AND deleted_at IS NULL ORDER BY position",
					[projectId],
				)
			).map((row) => row.name);

		beforeEach(() => mockPublishEvent.mockClear());

		it.each(
			MANAGERS,
		)("can be completed, reopened and converted by the %s", async (who) => {
			const phaseId = await insertPhase("Build");
			await insertMilestone("Beta");
			actAs(who);
			const done = await complete(phaseId);
			expect(done.status).toBe(200);
			expect(done.body.completedOn).toBe("2026-12-14");
			expect((await reopen(phaseId, 2)).status).toBe(200);
			const converted = await convert();
			expect(converted.status).toBe(201);
			expect(
				converted.body.phases.map((phase: { name: string }) => phase.name),
			).toEqual(["Beta"]);
		});

		it.each(
			except(MANAGERS),
		)("cannot be completed, reopened or converted by the %s", async (who) => {
			const phaseId = await insertPhase("Build");
			await insertMilestone("Beta");
			actAs(who);
			await expectRefused(() => complete(phaseId), completeRefusal);
			await q(
				"UPDATE tracker_phases SET completed_on = '2026-12-14', completion_reason = 'Moved on' WHERE id = $1",
				[phaseId],
			);
			await expectRefused(() => reopen(phaseId), completeRefusal);
			await expectRefused(() => convert(), convertRefusal);
			const [row] = await q(
				"SELECT to_char(completed_on, 'YYYY-MM-DD') AS completed_on, completion_reason FROM tracker_phases WHERE id = $1",
				[phaseId],
			);
			expect(row).toEqual({
				completed_on: "2026-12-14",
				completion_reason: "Moved on",
			});
		});

		it("answers 404 for a phase or project that is not in this workspace", async () => {
			const foreign = WORKSPACE_ID + 10;
			await q(
				"INSERT INTO workspaces (id, name, owner_user_id, is_personal) VALUES ($1, 'Foreign', $2, false)",
				[foreign, USERS.owner.id],
			);
			try {
				const foreignProject = await insertedId(
					"INSERT INTO tracker_projects (workspace_id, name, position) VALUES ($1, 'Theirs', 1024)",
					[foreign],
				);
				const foreignPhase = await insertedId(
					"INSERT INTO tracker_phases (project_id, name, position) VALUES ($1, 'Theirs', 1024)",
					[foreignProject],
				);
				actAs("owner");
				const phase = (suffix = "") =>
					`${BASE}/tracker/phases/${foreignPhase}${suffix}`;
				const results = await Promise.all([
					request(app)
						.post(`${PROJECTS}/${foreignProject}/phases`)
						.send({ name: "X" }),
					request(app).patch(phase()).send({ name: "X", version: 1 }),
					request(app).delete(phase()),
					request(app).post(phase("/complete")).send({ version: 1 }),
					request(app).post(phase("/reopen")).send({ version: 1 }),
					request(app)
						.post(`${PROJECTS}/${foreignProject}/milestones/convert`)
						.send({}),
				]);
				expect(results.map((res) => res.status)).toEqual([
					404, 404, 404, 404, 404, 404,
				]);
			} finally {
				await q("DELETE FROM tracker_projects WHERE workspace_id = $1", [
					foreign,
				]);
				await q("DELETE FROM workspaces WHERE id = $1", [foreign]);
			}
		});

		it("keeps phase order through create, edit, convert and delete", async () => {
			actAs("manager");
			const names = ["First", "Second", "Third"];
			const ids: number[] = [];
			for (const name of names) {
				const res = await request(app)
					.post(`${PROJECTS}/${projectId}/phases`)
					.send({ name });
				expect(res.status).toBe(201);
				ids.push(res.body.id);
			}
			const positions = async () =>
				await q<{ id: number; position: number; version: number }>(
					"SELECT id, position, version FROM tracker_phases WHERE project_id = $1 AND deleted_at IS NULL ORDER BY id",
					[projectId],
				);
			const before = await positions();
			expect(before[1]!.position).toBeGreaterThan(before[0]!.position);
			expect(before[2]!.position).toBeGreaterThan(before[1]!.position);

			const edited = await request(app)
				.patch(`${BASE}/tracker/phases/${ids[1]}`)
				.send({
					name: "Second b",
					startDate: "2026-12-02",
					endDate: "2026-12-04",
					version: 1,
				});
			expect(edited.status).toBe(200);
			const after = await positions();
			expect(after[1]).toEqual({ ...before[1]!, version: 2 });
			expect(await order()).toEqual(["First", "Second b", "Third"]);

			await insertMilestone("Beta");
			expect((await convert()).status).toBe(201);
			expect(await order()).toEqual(["First", "Second b", "Third", "Beta"]);

			expect(
				(await request(app).delete(`${BASE}/tracker/phases/${ids[1]}`)).status,
			).toBe(204);
			expect(await order()).toEqual(["First", "Third", "Beta"]);

			actAs("member");
			const list = await request(app).get(PROJECTS);
			expect(list.status).toBe(200);
			const project = list.body.find((p: { id: number }) => p.id === projectId);
			expect(project.phases.map((p: { name: string }) => p.name)).toEqual([
				"First",
				"Third",
				"Beta",
			]);
		});
	});

	describe("milestones", () => {
		const refusal =
			"Only Owners, Admins and this project's managers can change this project's milestones.";
		let milestoneId: number;
		const path = (id = projectId) => `${PROJECTS}/${id}/milestones`;
		const add = (id = projectId) =>
			request(app)
				.post(path(id))
				.send({ name: "GA", startDate: "2026-12-18", endDate: "2026-12-18" });
		const remove = (id = milestoneId) =>
			request(app).delete(`${BASE}/tracker/milestones/${id}`);
		const names = async () =>
			(
				await q(
					"SELECT name FROM tracker_milestones WHERE project_id = $1 ORDER BY name",
					[projectId],
				)
			).map((row) => row.name);

		beforeEach(async () => {
			milestoneId = await insertedId(
				`INSERT INTO tracker_milestones (workspace_id, project_id, name, start_date, end_date)
				 VALUES ($1, $2, 'Beta', '2026-12-10', '2026-12-10')`,
				[WORKSPACE_ID, projectId],
			);
		});

		it.each(MANAGERS)("can be added and removed by the %s", async (who) => {
			actAs(who);
			expect((await add()).status).toBe(201);
			expect((await remove()).status).toBe(204);
			expect(await names()).toEqual(["GA"]);
		});

		it.each(
			except(MANAGERS),
		)("refuse changes by the %s, who can see them", async (who) => {
			actAs(who);
			await expectRefused(() => add(), refusal);
			await expectRefused(() => remove(), refusal);
			const res = await request(app).get(path());
			expect(res.status).toBe(200);
			expect(res.body.milestones).toHaveLength(1);
		});

		it("answer 404 to a member when the milestone or project is gone", async () => {
			actAs("member");
			const gone = 2147483000;
			expect((await add(gone)).status).toBe(404);
			expect((await remove(gone)).status).toBe(404);
			await q("UPDATE tracker_projects SET deleted_at = now() WHERE id = $1", [
				projectId,
			]);
			expect((await add()).status).toBe(404);
			expect((await remove()).status).toBe(404);
		});

		it.each([
			["added", () => add()],
			["removed", () => remove()],
		])("cannot be %s by a manager who was removed just before", async (_what, send) => {
			const res = await whileManagerIsRemoved(send);
			expect(res.status).toBe(403);
			expect(await names()).toEqual(["Beta"]);
		});
	});

	describe("tasks of a project the member does not manage", () => {
		let build: number;
		let launch: number;
		beforeEach(async () => {
			build = await insertPhase("Build");
			launch = await insertPhase("Launch");
			actAs("member");
		});

		/** Edits one task over and over, each time with its latest version. */
		const editor = (path: string, version: number) => async (body: object) => {
			const res = await request(app)
				.patch(path)
				.send({ ...body, version });
			expect(res.body).toMatchObject(body);
			expect(res.status).toBe(200);
			version = res.body.version;
		};

		it("can be created in a phase, edited, rescheduled and moved", async () => {
			await insertColumn();
			const doing = await insertedId(
				"INSERT INTO columns (workspace_id, title, position) VALUES ($1, 'Doing', 2048)",
				[WORKSPACE_ID],
			);
			const created = await request(app)
				.post(`${BASE}/work-items`)
				.send({ title: "Task", projectId, phaseId: build });
			expect(created.status).toBe(201);
			const card = `${BASE}/cards/${created.body.id}`;
			const edit = editor(card, created.body.version);
			await edit({ title: "Renamed" });
			await edit({ dueDate: "2026-12-05" });
			await edit({ phaseId: launch });
			await edit({ phaseId: null });
			const moved = await request(app)
				.post(`${card}/move`)
				.send({ toColumnId: doing, index: 0 });
			expect(moved.status).toBe(200);
			expect(moved.body.columnId).toBe(doing);
		});

		it("can be put in the project and a phase when they had none", async () => {
			const id = await insertBoardCard(await insertColumn(), null);
			const [{ version }] = await q("SELECT version FROM cards WHERE id = $1", [
				id,
			]);
			await editor(
				`${BASE}/cards/${id}`,
				version,
			)({ projectId, phaseId: build });
		});

		it("can be changed and reordered while they are in no column", async () => {
			const tasks: { key: string; version: number }[] = [];
			for (const title of ["First", "Second"]) {
				await insertLegacyTask(WORKSPACE_ID, USERS.member, title);
			}
			const listed = await request(app).get(`${BASE}/work-items`);
			tasks.push(...listed.body);
			expect(tasks).toHaveLength(2);
			for (const task of tasks) {
				const edit = editor(`${BASE}/work-items/${task.key}`, task.version);
				await edit({ title: "Renamed", projectId, phaseId: launch });
				await edit({ phaseId: build });
				await edit({ startDate: "2026-12-01", endDate: "2026-12-05" });
			}
			const moved = await request(app)
				.patch(`${BASE}/work-items/${tasks[1]!.key}/position`)
				.send({ beforeKey: tasks[0]!.key });
			expect(moved.status).toBe(200);
		});
	});
});
