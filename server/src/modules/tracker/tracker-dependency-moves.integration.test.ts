// server/src/modules/tracker/tracker-dependency-moves.integration.test.ts
// Requires PostgreSQL. Gated: RUN_INTEGRATION=1
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-dependency-moves.integration.test.ts
// A link never becomes cross-project: a linked task drops its links when it moves
// (#478), and deleting the project drops them all (#406).
import "dotenv/config";
import cookieParser from "cookie-parser";
import express from "express";
import type { PoolClient } from "pg";
import request from "supertest";
import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";

const { currentUser, retryDelay } = vi.hoisted(() => ({
	currentUser: { id: 0, username: "", displayName: "" },
	retryDelay: vi.fn(),
}));

vi.mock("../../db/redis.js", () => ({
	getRedisClient: vi.fn(),
	connectRedis: vi.fn(),
}));

vi.mock("../../realtime.js", () => ({
	publishEvent: vi.fn().mockResolvedValue(undefined),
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

vi.mock("../../lib/busy-retry-delay.js", () => ({
	busyRetryDelay: retryDelay,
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

import {
	type CollabFixture,
	dropCollabWorkspaces,
	insertCard,
	setupCollabFixture,
} from "../../db/collab-fixture.test-support.js";
import { pool } from "../../db/pool.js";
import { confirmMove } from "../../lib/project-move.test-support.js";
import { createErrorHandler } from "../../middleware/error-handler.js";
import { api } from "../../routes.js";

const BASE = 2470; // Unused by the other collab-fixture suites.
const LINKED =
	"Remove this task's dependencies before moving it to another project.";
const app = express();
app.use(express.json());
app.use(cookieParser());
app.use("/api", api);
app.use(createErrorHandler());

const q = async (text: string, params: unknown[] = []) =>
	(await pool.query(text, params)).rows;
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

let fx: CollabFixture;
let project: number;
let other: number;
let nextKey = 1;

async function insertProject(name: string) {
	const [row] = await q(
		`INSERT INTO tracker_projects (workspace_id, name, position)
		 VALUES ($1, $2, 1000) RETURNING id`,
		[fx.workspaceId, name],
	);
	return row.id as number;
}

async function insertPhase(projectId: number, name: string) {
	const [row] = await q(
		`INSERT INTO tracker_phases (project_id, name, position)
		 VALUES ($1, $2, 1000) RETURNING id`,
		[projectId, name],
	);
	return row.id as number;
}

type Task = { id: number; url: string };

/** A task in the project, with the route that edits its kind. */
async function task(kind: "board" | "tracker", projectId = project) {
	const id = await insertCard(
		fx.workspaceId,
		kind === "board" ? fx.columnId : null,
		`${kind} task`,
	);
	const key = nextKey++;
	await q("UPDATE cards SET project_id = $2, key_number = $3 WHERE id = $1", [
		id,
		projectId,
		key,
	]);
	const ws = `/api/workspaces/${fx.workspaceId}`;
	const url =
		kind === "board" ? `${ws}/cards/${id}` : `${ws}/work-items/CW-${key}`;
	return { id, url } satisfies Task;
}
const patch = (target: Task, body: object) =>
	request(app).patch(target.url).send(body);
const link = (a: Task, b: Task, projectId = project) =>
	request(app)
		.post(
			`/api/workspaces/${fx.workspaceId}/tracker/projects/${projectId}/dependencies`,
		)
		.send({ predecessorId: a.id, successorId: b.id });
const row = async (id: number) =>
	(await q("SELECT * FROM cards WHERE id = $1", [id]))[0];
const eventCount = async () =>
	(
		await q(
			"SELECT count(*)::int AS n FROM card_events WHERE workspace_id = $1",
			[fx.workspaceId],
		)
	)[0].n as number;
const links = () =>
	q(
		`SELECT d.predecessor_id, d.successor_id FROM tracker_dependencies d
		 JOIN cards c ON c.id = d.predecessor_id WHERE c.workspace_id = $1`,
		[fx.workspaceId],
	);

/** Waits until `count` other connections wait for a row lock. */
async function untilBlocked(holder: PoolClient, count = 1) {
	const { rows } = await holder.query("SELECT pg_backend_pid() AS pid");
	for (let i = 0; i < 200; i++) {
		const [waiting] = await q(
			`SELECT count(*)::int AS n FROM pg_stat_activity
			 WHERE $1 = ANY(pg_blocking_pids(pid))`,
			[rows[0].pid],
		);
		if (waiting.n >= count) return;
		await sleep(10);
	}
	throw new Error("nothing waited for the lock");
}

async function withHolder<T>(body: (holder: PoolClient) => Promise<T>) {
	const holder = await pool.connect();
	try {
		await holder.query("BEGIN");
		return await body(holder);
	} finally {
		await holder.query("ROLLBACK").catch(() => undefined);
		holder.release();
	}
}

/** Adds a link the way the API does, without committing. */
async function holdNewLink(holder: PoolClient, a: Task, b: Task) {
	await holder.query("SELECT 1 FROM workspaces WHERE id = $1 FOR KEY SHARE", [
		fx.workspaceId,
	]);
	await holder.query("SELECT 1 FROM cards WHERE id = ANY($1) FOR SHARE", [
		[a.id, b.id],
	]);
	await holder.query(
		`INSERT INTO tracker_dependencies (predecessor_id, successor_id, project_id)
		 VALUES ($1, $2, $3)`,
		[a.id, b.id, project],
	);
}

describe.runIf(process.env.RUN_INTEGRATION)("moving linked tasks", () => {
	beforeEach(async () => {
		fx = await setupCollabFixture(BASE);
		await q("DELETE FROM tracker_projects WHERE workspace_id = $1", [
			fx.workspaceId,
		]);
		Object.assign(currentUser, fx.member);
		project = await insertProject("Launch");
		other = await insertProject("Other");
		retryDelay.mockReset().mockImplementation(() => sleep(20));
	});

	afterAll(async () => {
		await dropCollabWorkspaces(BASE);
		await pool.end();
	});

	describe.each(["board", "tracker"] as const)("a %s task", (kind) => {
		it.runIf(kind === "board").each(["predecessor", "successor"])(
			"names its link before it moves as a %s, then drops it",
			async (role) => {
				const phaseId = await insertPhase(other, "Beta");
				for (const body of [
					{ projectId: other },
					{ projectId: other, phaseId },
					{ projectId: null, title: "Renamed" },
					// Only this route takes the project from a phase alone.
					...(kind === "tracker" ? [{ phaseId }] : []),
				]) {
					const moving = await task(kind);
					const partner = await task("board");
					await (role === "predecessor"
						? link(moving, partner)
						: link(partner, moving));
					const before = await row(moving.id);
					const events = await eventCount();
					const res = await patch(moving, body);
					expect(res.status).toBe(409);
					expect(res.body.move.dependencies).toEqual([
						expect.objectContaining({
							id: partner.id,
							direction: role === "predecessor" ? "blocks" : "blocked_by",
						}),
					]);
					expect(await row(moving.id)).toEqual(before);
					expect(await eventCount()).toBe(events);
					expect(await links()).toHaveLength(1);

					const moved = await confirmMove((sent) => patch(moving, sent), body);
					expect(moved.status).toBe(200);
					expect(await links()).toEqual([]);
				}
			},
		);

		it.skipIf(kind === "board").each(["predecessor", "successor"])(
			"is not moved while it is a %s",
			async (role) => {
				const moving = await task(kind);
				const partner = await task("board");
				await (role === "predecessor"
					? link(moving, partner)
					: link(partner, moving));
				const phaseId = await insertPhase(other, "Beta");
				const before = await row(moving.id);
				const events = await eventCount();

				for (const body of [
					{ projectId: other },
					{ projectId: other, phaseId },
					{ projectId: null, title: "Renamed" },
					// Only this route takes the project from a phase alone.
					...(kind === "tracker" ? [{ phaseId }] : []),
				]) {
					const res = await patch(moving, body);
					expect(res.status).toBe(400);
					expect(res.body.error).toBe(LINKED);
				}
				expect(await row(moving.id)).toEqual(before);
				expect(await eventCount()).toBe(events);
			},
		);

		it("still saves changes that keep its project", async () => {
			const a = await task(kind);
			await link(a, await task("tracker"));
			const phaseId = await insertPhase(project, "Alpha");
			for (const body of [
				{ projectId: project },
				{ projectId: project, phaseId },
				{ title: "Renamed" },
			]) {
				expect((await patch(a, body)).status).toBe(200);
			}
			expect(await row(a.id)).toMatchObject({
				project_id: project,
				title: "Renamed",
			});
		});

		it("moves once nothing links it to a live task", async () => {
			const a = await task(kind);
			const b = await task("board");
			await link(a, b);
			await q("UPDATE cards SET deleted_at = now() WHERE id = $1", [b.id]);
			const res = await (kind === "board"
				? confirmMove((sent) => patch(a, sent), { projectId: other })
				: patch(a, { projectId: other }));
			expect(res.status).toBe(200);
			expect((await row(a.id)).project_id).toBe(other);
		});

		it("reports a stale version before the links", async () => {
			const a = await task(kind);
			await link(a, await task("board"));
			const res = await patch(a, { projectId: other, version: 99 });
			expect(res.status).toBe(409);
			expect(res.body.code).toBe("version_conflict");
		});

		it("sees a link that was being added when the move started", async () => {
			const a = await task(kind);
			const b = await task("board");
			const res = await withHolder(async (holder) => {
				await holdNewLink(holder, a, b);
				const moving = patch(a, { projectId: other }).then((r) => r);
				await untilBlocked(holder);
				await holder.query("COMMIT");
				return moving;
			});
			if (kind === "board") {
				expect(res.status).toBe(409);
				expect(res.body.move.dependencies).toMatchObject([{ id: b.id }]);
			} else {
				expect(res.status).toBe(400);
				expect(res.body.error).toBe(LINKED);
			}
			expect((await row(a.id)).project_id).toBe(project);
		});
	});

	it("refuses a link to a task that was being moved", async () => {
		const a = await task("board");
		const b = await task("tracker");
		const res = await withHolder(async (holder) => {
			await holder.query("UPDATE cards SET project_id = $2 WHERE id = $1", [
				b.id,
				other,
			]);
			const adding = link(a, b).then((r) => r);
			while (retryDelay.mock.calls.length === 0) await sleep(10);
			await holder.query("COMMIT");
			return adding;
		});
		expect(res.status).toBe(400);
		expect(res.body.error).toBe("Both tasks must be in this project.");
		expect(await links()).toHaveLength(0);
	});

	describe("deleting the project", () => {
		const removeProject = () =>
			request(app).delete(
				`/api/workspaces/${fx.workspaceId}/tracker/projects/${project}`,
			);

		it("drops its links and frees its tasks", async () => {
			const a = await task("board");
			const b = await task("tracker");
			await link(a, b);
			const c = await task("board", other);
			const d = await task("board", other);
			await link(c, d, other);

			expect((await removeProject()).status).toBe(204);
			expect(await links()).toEqual([
				{ predecessor_id: c.id, successor_id: d.id },
			]);
			expect((await row(b.id)).deleted_at).toBeNull();
			expect((await patch(a, { projectId: other })).status).toBe(200);
		});

		it("also drops a link that was being added", async () => {
			const a = await task("board");
			const b = await task("board");
			const res = await withHolder(async (holder) => {
				await holdNewLink(holder, a, b);
				const removing = removeProject().then((r) => r);
				await untilBlocked(holder);
				await holder.query("COMMIT");
				return removing;
			});
			expect(res.status).toBe(204);
			expect(await links()).toHaveLength(0);
		});
	});
});
