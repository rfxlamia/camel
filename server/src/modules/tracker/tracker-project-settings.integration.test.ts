// server/src/modules/tracker/tracker-project-settings.integration.test.ts
// Requires PostgreSQL. Gated: RUN_INTEGRATION=1
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-project-settings.integration.test.ts
// Planning settings per project (#407): who may change them, isolation between
// projects, version locking, and no effect on work items or history.
import "dotenv/config";
import cookieParser from "cookie-parser";
import express from "express";
import type { PoolClient } from "pg";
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

const WORKSPACE_ID = 74070; // Isolated from every other integration test.
const OTHER_WORKSPACE_ID = 74079;
const OWNER = { id: 74071, username: "plan-owner", displayName: "Plan Owner" };
const ADMIN = { id: 74072, username: "plan-admin", displayName: "Plan Admin" };
const MEMBER = {
	id: 74073,
	username: "plan-member",
	displayName: "Plan Member",
};
const OUTSIDER = {
	id: 74074,
	username: "plan-outsider",
	displayName: "Plan Outsider",
};
const USERS = [OWNER, ADMIN, MEMBER, OUTSIDER];
const PROJECTS = `/api/workspaces/${WORKSPACE_ID}/tracker/projects`;

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use("/api", api);
app.use(createErrorHandler());

async function q<T = any>(text: string, params: unknown[] = []): Promise<T[]> {
	return (await pool.query(text, params)).rows as T[];
}

function actAs(user: typeof OWNER) {
	Object.assign(currentUser, user);
}

async function cleanup() {
	const ids = [WORKSPACE_ID, OTHER_WORKSPACE_ID];
	await q("DELETE FROM card_events WHERE workspace_id = ANY($1)", [ids]);
	await q("DELETE FROM cards WHERE workspace_id = ANY($1)", [ids]);
	await q("DELETE FROM tracker_projects WHERE workspace_id = ANY($1)", [ids]);
	await q("DELETE FROM columns WHERE workspace_id = ANY($1)", [ids]);
	await q("DELETE FROM tracker_vocabularies WHERE workspace_id = ANY($1)", [
		ids,
	]);
	await q("DELETE FROM workspaces WHERE id = ANY($1)", [ids]);
	await q("DELETE FROM users WHERE id = ANY($1)", [USERS.map((u) => u.id)]);
}

async function setup() {
	await cleanup();
	for (const user of USERS) {
		await q(
			`INSERT INTO users (id, username, display_name, password_hash)
			 VALUES ($1, $2, $3, 'hashed')`,
			[user.id, user.username, user.displayName],
		);
	}
	for (const id of [WORKSPACE_ID, OTHER_WORKSPACE_ID]) {
		await q(
			`INSERT INTO workspaces (id, name, owner_user_id, is_personal)
			 VALUES ($1, 'Planning', $2, false)`,
			[id, OWNER.id],
		);
	}
	for (const [user, role] of [
		[OWNER, "owner"],
		[ADMIN, "admin"],
		[MEMBER, "member"],
	] as const) {
		await q(
			"INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, $3)",
			[WORKSPACE_ID, user.id, role],
		);
	}
	mockPublishEvent.mockReset();
	mockPublishEvent.mockResolvedValue(undefined);
	actAs(OWNER);
}

/** A user as project responses and activity name them. */
const person = ({ id, username, displayName }: typeof OWNER) => ({
	userId: id,
	username,
	displayName,
});

/** A project row as it was before this feature: no creator, all defaults. */
async function insertProject(name: string, workspaceId = WORKSPACE_ID) {
	const [row] = await q<{ id: number }>(
		"INSERT INTO tracker_projects (workspace_id, name, position) VALUES ($1, $2, 1024) RETURNING id",
		[workspaceId, name],
	);
	return row!.id;
}

const settingsPath = (id: number) => `${PROJECTS}/${id}/settings`;

function patchSettings(id: number, body: object) {
	return request(app).patch(settingsPath(id)).send(body);
}

async function listed(id: number) {
	const res = await request(app).get(PROJECTS);
	expect(res.status).toBe(200);
	const project = res.body.find((p: { id: number }) => p.id === id);
	expect(project).toBeDefined();
	return project;
}

const projectRow = async (id: number) =>
	(await q("SELECT * FROM tracker_projects WHERE id = $1", [id]))[0];

const events = () =>
	q("SELECT * FROM card_events WHERE workspace_id = $1 ORDER BY id", [
		WORKSPACE_ID,
	]);

/** Runs `work` while another connection holds `lockSql`, then releases it. */
async function whileHolding(
	lockSql: string,
	id: number,
	work: (holder: PoolClient, pid: number) => Promise<void>,
) {
	const holder = await pool.connect();
	try {
		await holder.query("BEGIN");
		const pid = (await holder.query("SELECT pg_backend_pid() AS pid")).rows[0]
			.pid as number;
		await holder.query(lockSql, [id]);
		await work(holder, pid);
	} finally {
		await holder.query("ROLLBACK");
		holder.release();
	}
}

async function waitUntilBlockedBy(pid: number) {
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
}

describe.skipIf(!process.env.RUN_INTEGRATION)("project settings", () => {
	beforeEach(setup);

	describe("shared default view (#471)", () => {
		const storedView = async (id: number) =>
			(await projectRow(id)).default_view;

		it("starts a new project on Timeline", async () => {
			const res = await request(app).post(PROJECTS).send({ name: "Release" });
			expect(res.status).toBe(201);
			expect(res.body.defaultView).toBe("timeline");
			expect(await storedView(res.body.id)).toBe("timeline");
		});

		it("reports List for a project of before this feature", async () => {
			const id = await insertProject("Release");
			expect(await storedView(id)).toBeNull();
			expect((await listed(id)).defaultView).toBe("list");
		});

		it.each([
			["the Owner", OWNER],
			["an Admin", ADMIN],
			["a manager of the project", MEMBER],
		])("lets %s change it", async (_name, user) => {
			const id = await insertProject("Release");
			await q(
				"INSERT INTO tracker_project_managers (project_id, workspace_id, user_id) VALUES ($1, $2, $3)",
				[id, WORKSPACE_ID, MEMBER.id],
			);
			actAs(user);
			const res = await patchSettings(id, {
				version: 1,
				defaultView: "board",
			});
			expect(res.status).toBe(200);
			expect(res.body).toMatchObject({ version: 2, defaultView: "board" });
			expect(await storedView(id)).toBe("board");
			const [event] = await events();
			expect(event.payload.settings).toEqual({
				defaultView: { from: "list", to: "board" },
			});
		});

		describe.each(["overview", "reports"])("%s (#563)", (defaultView) => {
			it.each([
				["the Owner", OWNER],
				["an Admin", ADMIN],
				["a manager of the project", MEMBER],
			])("lets %s set the shared default to this view", async (_name, user) => {
				const id = await insertProject("Release");
				await q(
					"INSERT INTO tracker_project_managers (project_id, workspace_id, user_id) VALUES ($1, $2, $3)",
					[id, WORKSPACE_ID, MEMBER.id],
				);
				actAs(user);
				const res = await patchSettings(id, {
					version: 1,
					defaultView,
				});
				expect(res.status).toBe(200);
				expect(res.body).toMatchObject({ version: 2, defaultView });
				expect(await storedView(id)).toBe(defaultView);
			});
		});
		it.each([
			"reports",
			"timeline",
			"list",
		])("refuses a member who asks for %s with 403", async (defaultView) => {
			const id = await insertProject("Release");
			const before = await projectRow(id);
			actAs(MEMBER);
			const res = await patchSettings(id, { version: 1, defaultView });
			expect(res.status).toBe(403);
			expect(await projectRow(id)).toEqual(before);
			expect(await events()).toEqual([]);
		});

		it("does nothing when a project of before is set to List", async () => {
			const id = await insertProject("Release");
			const before = await projectRow(id);
			const res = await patchSettings(id, { version: 1, defaultView: "list" });
			expect(res.status).toBe(200);
			expect(res.body).toMatchObject({ version: 1, defaultView: "list" });
			expect(await projectRow(id)).toEqual(before);
			expect(await events()).toEqual([]);
			expect(mockPublishEvent).not.toHaveBeenCalled();
		});

		it.each(["calendar", "", null, 1])("answers 400 for %j", async (value) => {
			const id = await insertProject("Release");
			const res = await patchSettings(id, { version: 1, defaultView: value });
			expect(res.status).toBe(400);
			expect(await storedView(id)).toBeNull();
		});
	});

	afterAll(async () => {
		await cleanup();
		await pool.end();
	});

	describe("defaults", () => {
		it("keeps both settings off for existing and new projects", async () => {
			const existing = await insertProject("Existing");
			const created = await request(app).post(PROJECTS).send({ name: "New" });
			expect(created.status).toBe(201);
			const off = { sprintsEnabled: false, timeEstimatesEnabled: false };
			expect(created.body).toMatchObject(off);
			expect(await listed(existing)).toMatchObject({ ...off, version: 1 });
			expect(await listed(created.body.id)).toMatchObject(off);
		});
	});

	describe("changing settings", () => {
		it.each([
			["owner", OWNER],
			["admin", ADMIN],
		])("lets an %s change each setting on its own", async (_role, user) => {
			actAs(user);
			const id = await insertProject("Release");

			const sprints = await patchSettings(id, {
				version: 1,
				sprintsEnabled: true,
			});
			expect(sprints.status).toBe(200);
			expect(sprints.body).toMatchObject({
				id,
				version: 2,
				sprintsEnabled: true,
				timeEstimatesEnabled: false,
			});

			const estimates = await patchSettings(id, {
				version: 2,
				timeEstimatesEnabled: true,
			});
			expect(estimates.status).toBe(200);
			expect(await listed(id)).toMatchObject({
				version: 3,
				sprintsEnabled: true,
				timeEstimatesEnabled: true,
			});

			await patchSettings(id, { version: 3, sprintsEnabled: false });
			expect(await listed(id)).toMatchObject({
				sprintsEnabled: false,
				timeEstimatesEnabled: true,
			});
		});

		it("changes both settings in one request and answers with the phases", async () => {
			const id = await insertProject("Release");
			await q(
				"INSERT INTO tracker_phases (project_id, name, position) VALUES ($1, 'Build', 1024)",
				[id],
			);
			const res = await patchSettings(id, {
				version: 1,
				sprintsEnabled: true,
				timeEstimatesEnabled: true,
			});
			expect(res.status).toBe(200);
			expect(res.body).toMatchObject({
				version: 2,
				sprintsEnabled: true,
				timeEstimatesEnabled: true,
				phases: [{ name: "Build" }],
			});
			expect(mockPublishEvent).toHaveBeenCalledWith(
				WORKSPACE_ID,
				expect.objectContaining({ type: "tracker.project.updated" }),
			);
		});

		it("refuses a member with 403 and changes nothing", async () => {
			const id = await insertProject("Release");
			const before = await projectRow(id);
			actAs(MEMBER);
			const res = await patchSettings(id, { version: 1, sprintsEnabled: true });
			expect(res.status).toBe(403);
			expect(await projectRow(id)).toEqual(before);
			expect(await events()).toEqual([]);
			expect(mockPublishEvent).not.toHaveBeenCalled();
		});

		it("leaves the other project in the workspace alone", async () => {
			const release = await insertProject("Release");
			const support = await insertProject("Support");
			await patchSettings(support, { version: 1, timeEstimatesEnabled: true });
			const before = await projectRow(support);
			const res = await patchSettings(release, {
				version: 1,
				sprintsEnabled: true,
			});
			expect(res.status).toBe(200);
			expect(await projectRow(support)).toEqual(before);
			expect(await listed(release)).toMatchObject({
				sprintsEnabled: true,
				timeEstimatesEnabled: false,
			});
		});

		it.each([
			["a new value", true],
			["the value it already has", false],
		])("answers 409 for a stale version sent with %s", async (_name, value) => {
			const id = await insertProject("Release");
			await q("UPDATE tracker_projects SET version = 5 WHERE id = $1", [id]);
			const before = await projectRow(id);
			const res = await patchSettings(id, {
				version: 4,
				sprintsEnabled: value,
			});
			expect(res.status).toBe(409);
			expect(res.body.code).toBe("version_conflict");
			expect(await projectRow(id)).toEqual(before);
		});

		it("does nothing when the value is already set", async () => {
			const id = await insertProject("Release");
			const before = await projectRow(id);
			const res = await patchSettings(id, {
				version: 1,
				sprintsEnabled: false,
			});
			expect(res.status).toBe(200);
			expect(res.body.version).toBe(1);
			expect(await projectRow(id)).toEqual(before);
			expect(await events()).toEqual([]);
			expect(mockPublishEvent).not.toHaveBeenCalled();
		});

		it.each([
			["no setting", { version: 1 }],
			["only unknown keys", { version: 1, points: true }],
			["a null setting", { version: 1, sprintsEnabled: null }],
			["a text setting", { version: 1, timeEstimatesEnabled: "yes" }],
			["no version", { sprintsEnabled: true }],
		])("answers 400 for %s", async (_name, body) => {
			const id = await insertProject("Release");
			const res = await patchSettings(id, body);
			expect(res.status).toBe(400);
			expect(typeof res.body.error).toBe("string");
			expect((await projectRow(id)).version).toBe(1);
		});

		it("answers 404 for a deleted project and for another workspace's project", async () => {
			const deleted = await insertProject("Gone");
			await q("UPDATE tracker_projects SET deleted_at = now() WHERE id = $1", [
				deleted,
			]);
			const foreign = await insertProject("Foreign", OTHER_WORKSPACE_ID);
			for (const id of [deleted, foreign]) {
				const res = await patchSettings(id, {
					version: 1,
					sprintsEnabled: true,
				});
				expect(res.status).toBe(404);
				expect((await projectRow(id)).sprints_enabled).toBe(false);
			}
		});
	});

	describe("project managers", () => {
		async function appoint(projectId: number, user: typeof OWNER, at: string) {
			await q(
				"INSERT INTO tracker_project_managers (project_id, workspace_id, user_id, created_at) VALUES ($1, $2, $3, $4)",
				[projectId, WORKSPACE_ID, user.id, at],
			);
		}

		it("lists no manager for an existing project", async () => {
			const id = await insertProject("Existing");
			expect((await listed(id)).managers).toEqual([]);
		});

		it.each([
			["owner", OWNER],
			["admin", ADMIN],
			["member", MEMBER],
		])("makes the creating %s the project's manager", async (_role, user) => {
			actAs(user);
			const created = await request(app).post(PROJECTS).send({ name: "Mine" });
			expect(created.status).toBe(201);
			const access = { managers: [person(user)], canManage: true };
			expect(created.body).toMatchObject(access);
			expect(await listed(created.body.id)).toMatchObject(access);
		});

		it("lets a manager change the settings of their own project only", async () => {
			const release = await insertProject("Release");
			const support = await insertProject("Support");
			await appoint(release, MEMBER, "2026-12-01");
			const supportBefore = await listed(support);
			actAs(MEMBER);

			for (const [version, setting] of [
				[1, "sprintsEnabled"],
				[2, "timeEstimatesEnabled"],
			] as const) {
				const res = await patchSettings(release, { version, [setting]: true });
				expect(res.status).toBe(200);
				expect(res.body).toMatchObject({
					[setting]: true,
					managers: [person(MEMBER)],
					canManage: true,
				});
			}
			const same = await patchSettings(release, {
				version: 3,
				sprintsEnabled: true,
			});
			expect(same.body).toMatchObject({ version: 3, canManage: true });

			const denied = await patchSettings(support, {
				version: 1,
				sprintsEnabled: true,
			});
			expect(denied.status).toBe(403);
			expect(denied.body.error).toContain("managers");
			actAs(OWNER);
			expect(await listed(support)).toEqual(supportBefore);
		});

		it("tells each viewer whether they can manage", async () => {
			const release = await insertProject("Release");
			const support = await insertProject("Support");
			await appoint(release, MEMBER, "2026-12-01");
			for (const [user, onRelease, onSupport, canAppoint] of [
				[OWNER, true, true, true],
				[ADMIN, true, true, true],
				[MEMBER, true, false, false],
			] as const) {
				actAs(user);
				expect((await listed(release)).canAppoint).toBe(canAppoint);
				expect((await listed(release)).canManage).toBe(onRelease);
				expect((await listed(support)).canManage).toBe(onSupport);
			}
		});

		it("lists several managers in the order they were appointed", async () => {
			const id = await insertProject("Release");
			await appoint(id, MEMBER, "2026-12-01");
			await appoint(id, ADMIN, "2026-12-02");
			expect((await listed(id)).managers).toEqual([
				person(MEMBER),
				person(ADMIN),
			]);
		});

		it("keeps managers in the answer to a rename", async () => {
			const id = await insertProject("Release");
			await appoint(id, MEMBER, "2026-12-01");
			actAs(MEMBER);
			const res = await request(app)
				.patch(`${PROJECTS}/${id}`)
				.send({ name: "Release 2", version: 1 });
			expect(res.status).toBe(200);
			expect(res.body).toMatchObject({
				managers: [person(MEMBER)],
				canManage: true,
			});
		});

		it("drops a manager whose membership ends", async () => {
			const id = await insertProject("Release");
			await appoint(id, MEMBER, "2026-12-01");
			await q(
				"DELETE FROM workspace_members WHERE workspace_id = $1 AND user_id = $2",
				[WORKSPACE_ID, MEMBER.id],
			);
			expect((await listed(id)).managers).toEqual([]);
		});
	});

	describe("appointing and removing managers", () => {
		const managerPath = (projectId: number, userId: number | string) =>
			`${PROJECTS}/${projectId}/managers/${userId}`;
		const put = (projectId: number, user: { id: number | string }) =>
			request(app).put(managerPath(projectId, user.id));
		const remove = (projectId: number, user: { id: number | string }) =>
			request(app).delete(managerPath(projectId, user.id));
		const ids = (managers: { userId: number }[]) =>
			managers.map((m) => m.userId);

		it.each([
			["owner", OWNER],
			["admin", ADMIN],
		])("lets an %s appoint several people and remove one", async (_r, user) => {
			actAs(user);
			const release = await insertProject("Release");
			const support = await insertProject("Support");
			expect((await put(support, OWNER)).status).toBe(200);

			expect((await put(release, MEMBER)).status).toBe(200);
			const second = await put(release, ADMIN);
			expect(second.status).toBe(200);
			expect(ids(second.body.managers)).toEqual([MEMBER.id, ADMIN.id]);
			expect(ids((await listed(release)).managers)).toEqual([
				MEMBER.id,
				ADMIN.id,
			]);

			const removed = await remove(release, MEMBER);
			expect(removed.status).toBe(200);
			expect(ids(removed.body.managers)).toEqual([ADMIN.id]);
			const after = await listed(release);
			expect(ids(after.managers)).toEqual([ADMIN.id]);
			expect(after.version).toBe(1);
			expect(ids((await listed(support)).managers)).toEqual([OWNER.id]);

			expect((await events()).slice(1).map((e) => e.payload)).toEqual([
				{ projectId: release, name: "Release", managerAdded: person(MEMBER) },
				{ projectId: release, name: "Release", managerAdded: person(ADMIN) },
				{ projectId: release, name: "Release", managerRemoved: person(MEMBER) },
			]);
		});

		it("does nothing when the person is already in the wanted state", async () => {
			const id = await insertProject("Release");
			await put(id, MEMBER);
			const before = await events();
			mockPublishEvent.mockClear();
			const again = await put(id, MEMBER);
			expect(again.status).toBe(200);
			expect(ids(again.body.managers)).toEqual([MEMBER.id]);
			const absent = await remove(id, ADMIN);
			expect(absent.status).toBe(200);
			expect(ids(absent.body.managers)).toEqual([MEMBER.id]);
			expect(await events()).toEqual(before);
			expect(mockPublishEvent).not.toHaveBeenCalled();
		});

		it("refuses members and project managers", async () => {
			const release = await insertProject("Release");
			const support = await insertProject("Support");
			await put(release, MEMBER);
			await put(support, ADMIN);
			actAs(MEMBER);
			for (const res of [
				await put(release, ADMIN),
				await remove(release, MEMBER),
				await put(support, MEMBER),
				await remove(support, ADMIN),
			]) {
				expect(res.status).toBe(403);
			}
			expect(ids((await listed(release)).managers)).toEqual([MEMBER.id]);
			expect(ids((await listed(support)).managers)).toEqual([ADMIN.id]);
		});

		it("answers 404 outside the workspace and 400 for a bad user id", async () => {
			const id = await insertProject("Release");
			expect((await put(id, OUTSIDER)).status).toBe(404);
			expect((await put(id, { id: "me" })).status).toBe(400);
			expect((await listed(id)).managers).toEqual([]);

			const deleted = await insertProject("Gone");
			await q("UPDATE tracker_projects SET deleted_at = now() WHERE id = $1", [
				deleted,
			]);
			const foreign = await insertProject("Foreign", OTHER_WORKSPACE_ID);
			for (const projectId of [deleted, foreign]) {
				expect((await put(projectId, MEMBER)).status).toBe(404);
				expect((await remove(projectId, MEMBER)).status).toBe(404);
			}
		});

		it("drops a manager removed from the workspace, also after they rejoin", async () => {
			const id = await insertProject("Release");
			expect((await put(id, MEMBER)).status).toBe(200);
			const res = await request(app).delete(
				`/api/workspaces/${WORKSPACE_ID}/members/${MEMBER.id}`,
			);
			expect(res.status).toBeLessThan(300);
			expect((await listed(id)).managers).toEqual([]);
			await q(
				"INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'member')",
				[WORKSPACE_ID, MEMBER.id],
			);
			expect((await listed(id)).managers).toEqual([]);
		});

		it("answers 404 when the membership ends while the appointment waits", async () => {
			const id = await insertProject("Release");
			let pending: Promise<request.Response> | undefined;
			await whileHolding(
				"SELECT id FROM workspaces WHERE id = $1 FOR UPDATE",
				WORKSPACE_ID,
				async (holder, pid) => {
					pending = put(id, MEMBER).then((res) => res);
					await waitUntilBlockedBy(pid);
					await holder.query(
						"DELETE FROM workspace_members WHERE workspace_id = $1 AND user_id = $2",
						[WORKSPACE_ID, MEMBER.id],
					);
					await holder.query("COMMIT");
				},
			);
			expect((await pending)?.status).toBe(404);
			expect((await listed(id)).managers).toEqual([]);
		});
	});

	describe("work items and history", () => {
		it("leaves cards and earlier events untouched and records each change", async () => {
			await seedTrackerVocabulary(db, WORKSPACE_ID);
			const [column] = await q<{ id: number }>(
				"INSERT INTO columns (workspace_id, title, position, status_role) VALUES ($1, 'Backlog', 1024, 'backlog') RETURNING id",
				[WORKSPACE_ID],
			);
			const id = await insertProject("Release");
			const [phase] = await q<{ id: number }>(
				"INSERT INTO tracker_phases (project_id, name, position) VALUES ($1, 'Build', 1024) RETURNING id",
				[id],
			);
			const cards = `/api/workspaces/${WORKSPACE_ID}/cards`;
			for (const title of ["On the board", "Without a column"]) {
				const res = await request(app).post(cards).send({
					columnId: column!.id,
					title,
					projectId: id,
					phaseId: phase!.id,
					dueDate: "2027-01-15",
				});
				expect(res.status).toBe(201);
			}
			// A legacy tracker item has no column.
			await q("UPDATE cards SET column_id = NULL WHERE title = $1", [
				"Without a column",
			]);
			const cardRows = () =>
				q("SELECT * FROM cards WHERE project_id = $1 ORDER BY id", [id]);
			const cardsBefore = await cardRows();
			expect(cardsBefore).toHaveLength(2);
			const eventsBefore = await events();
			expect(eventsBefore.length).toBeGreaterThan(0);

			let version = 1;
			for (const setting of ["sprintsEnabled", "timeEstimatesEnabled"]) {
				for (const value of [true, false]) {
					const res = await patchSettings(id, { version, [setting]: value });
					expect(res.status).toBe(200);
					version = res.body.version;
				}
			}

			expect(await cardRows()).toEqual(cardsBefore);
			const eventsAfter = await events();
			expect(eventsAfter.slice(0, eventsBefore.length)).toEqual(eventsBefore);
			expect(
				eventsAfter
					.slice(eventsBefore.length)
					.map((e) => [e.event_type, e.actor_id, e.payload]),
			).toEqual(
				[
					{ sprintsEnabled: { from: false, to: true } },
					{ sprintsEnabled: { from: true, to: false } },
					{ timeEstimatesEnabled: { from: false, to: true } },
					{ timeEstimatesEnabled: { from: true, to: false } },
				].map((settings) => [
					"tracker_project_updated",
					OWNER.id,
					{ projectId: id, name: "Release", settings },
				]),
			);
		});
	});

	describe("locking", () => {
		it("waits for the workspace row before it locks the project", async () => {
			const id = await insertProject("Release");
			let pending: Promise<request.Response> | undefined;
			await whileHolding(
				"SELECT id FROM workspaces WHERE id = $1 FOR UPDATE",
				WORKSPACE_ID,
				async (holder, pid) => {
					pending = patchSettings(id, {
						version: 1,
						sprintsEnabled: true,
					}).then((res) => res);
					await waitUntilBlockedBy(pid);
					await holder.query(
						"SELECT id FROM tracker_projects WHERE id = $1 FOR NO KEY UPDATE NOWAIT",
						[id],
					);
				},
			);
			expect((await pending)?.status).toBe(200);
		});

		it("does not wait for foreign-key locks on the project", async () => {
			const id = await insertProject("Release");
			await whileHolding(
				"SELECT id FROM tracker_projects WHERE id = $1 FOR KEY SHARE",
				id,
				async () => {
					const res = await Promise.race([
						patchSettings(id, { version: 1, sprintsEnabled: true }),
						new Promise<never>((_, reject) =>
							setTimeout(() => reject(new Error("PATCH was blocked")), 3000),
						),
					]);
					expect(res.status).toBe(200);
				},
			);
		});
	});
});
