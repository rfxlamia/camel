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
	});
});
