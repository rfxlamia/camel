// server/src/modules/tracker/tracker-dependencies.integration.test.ts
// Requires PostgreSQL. Gated: RUN_INTEGRATION=1
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-dependencies.integration.test.ts
// Finish-to-start links between tasks of one project (#406).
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

const { currentUser, mockPublishEvent, retryDelay } = vi.hoisted(() => ({
	currentUser: { id: 0, username: "", displayName: "" },
	mockPublishEvent: vi.fn(),
	retryDelay: vi.fn(),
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
import { createErrorHandler } from "../../middleware/error-handler.js";
import { api } from "../../routes.js";

const BASE = 2460; // Unused by the other collab-fixture suites.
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

async function insertProject(name: string, ws = fx.workspaceId) {
	const [row] = await q(
		`INSERT INTO tracker_projects (workspace_id, name, position)
		 VALUES ($1, $2, 1000) RETURNING id`,
		[ws, name],
	);
	return row.id as number;
}

/** A task in the project; a board card unless `placed` is false. */
async function task(
	title: string,
	{ placed = true, projectId = project as number | null } = {},
) {
	const id = await insertCard(
		fx.workspaceId,
		placed ? fx.columnId : null,
		title,
	);
	await q("UPDATE cards SET project_id = $2 WHERE id = $1", [id, projectId]);
	return id;
}

const path = (projectId: number | string = project, ws = fx.workspaceId) =>
	`/api/workspaces/${ws}/tracker/projects/${projectId}/dependencies`;
const add = (predecessorId: unknown, successorId: unknown, at = path()) =>
	request(app).post(at).send({ predecessorId, successorId });
const remove = (
	predecessorId: number | string,
	successorId: number | string,
	at = path(),
) => request(app).delete(`${at}/${predecessorId}/${successorId}`);
const list = async () => {
	const res = await request(app).get(path());
	expect(res.status).toBe(200);
	return res.body.dependencies as {
		predecessorId: number;
		successorId: number;
	}[];
};
const stored = () =>
	q("SELECT * FROM tracker_dependencies WHERE project_id = $1", [project]);
const events = () =>
	q(
		`SELECT event_type, card_id, actor_id, payload FROM card_events
		 WHERE workspace_id = $1 AND event_type LIKE 'tracker_dependency%'
		 ORDER BY id`,
		[fx.workspaceId],
	);

async function lockWaiters(text: string): Promise<number> {
	const [row] = await q(
		`SELECT count(*)::int AS n FROM pg_stat_activity
		 WHERE datname = current_database() AND wait_event_type = 'Lock'
		   AND query ILIKE $1`,
		[`%${text}%`],
	);
	return row.n;
}

async function until(check: () => Promise<boolean> | boolean) {
	for (let i = 0; i < 200; i++) {
		if (await check()) return;
		await sleep(10);
	}
	throw new Error("condition was not reached");
}

/** Runs `body` with a second connection in an open transaction. */
async function withHolder(body: (holder: PoolClient) => Promise<void>) {
	const holder = await pool.connect();
	try {
		await holder.query("BEGIN");
		await holder.query("SET LOCAL lock_timeout = '3s'");
		await body(holder);
	} finally {
		await holder.query("ROLLBACK").catch(() => undefined);
		holder.release();
	}
}

describe.runIf(process.env.RUN_INTEGRATION)("task dependencies", () => {
	beforeEach(async () => {
		fx = await setupCollabFixture(BASE);
		await q("DELETE FROM tracker_projects WHERE workspace_id = ANY($1)", [
			[fx.workspaceId, fx.foreignWorkspaceId],
		]);
		Object.assign(currentUser, fx.member);
		project = await insertProject("Launch");
		mockPublishEvent.mockReset().mockResolvedValue(undefined);
		retryDelay.mockReset().mockImplementation(() => sleep(20));
	});

	afterAll(async () => {
		await dropCollabWorkspaces(BASE);
		await pool.end();
	});

	describe("adding and removing", () => {
		it("links board cards and unplaced tasks in both directions", async () => {
			const card = await task("Card");
			const loose = await task("Loose", { placed: false });
			const other = await task("Other", { placed: false });

			const first = await add(card, loose);
			expect(first.status).toBe(201);
			expect(first.body).toEqual({ predecessorId: card, successorId: loose });
			expect((await add(loose, other)).status).toBe(201);
			expect((await add(card, other)).status).toBe(201);

			expect(await list()).toHaveLength(3);
			expect((await remove(card, loose)).status).toBe(204);
			expect(await list()).toEqual(
				expect.arrayContaining([
					{ predecessorId: loose, successorId: other },
					{ predecessorId: card, successorId: other },
				]),
			);
			expect(await list()).toHaveLength(2);
		});

		it("records and publishes one event per change", async () => {
			const a = await task("Design");
			const b = await task("Build");
			await add(a, b);
			expect(mockPublishEvent).toHaveBeenCalledTimes(1);
			expect(mockPublishEvent).toHaveBeenCalledWith(
				fx.workspaceId,
				expect.objectContaining({ type: "tracker.project.updated" }),
			);
			await remove(a, b);
			expect(mockPublishEvent).toHaveBeenCalledTimes(2);

			const payload = {
				projectId: project,
				predecessorId: a,
				successorId: b,
				cardTitle: "Build",
				predecessorTitle: "Design",
			};
			expect(await events()).toEqual(
				["tracker_dependency_added", "tracker_dependency_removed"].map(
					(event_type) => ({
						event_type,
						card_id: b,
						actor_id: fx.member.id,
						payload,
					}),
				),
			);
		});

		it("does nothing when the link already exists", async () => {
			const a = await task("A");
			const b = await task("B");
			await add(a, b);
			const again = await add(a, b);
			expect(again.status).toBe(200);
			expect(await stored()).toHaveLength(1);
			expect(await events()).toHaveLength(1);
			expect(mockPublishEvent).toHaveBeenCalledTimes(1);
		});

		it("answers 404 for a link that is not there", async () => {
			const a = await task("A");
			const b = await task("B");
			expect((await remove(a, b)).status).toBe(404);
			await add(a, b);
			expect((await remove(b, a)).status).toBe(404);
			await q("UPDATE cards SET deleted_at = now() WHERE id = $1", [a]);
			expect((await remove(a, b)).status).toBe(404);
			expect(await events()).toHaveLength(1);
			expect(mockPublishEvent).toHaveBeenCalledTimes(1);
		});

		it("never touches the tasks themselves", async () => {
			const a = await task("A");
			const b = await task("B");
			await q(
				"UPDATE cards SET start_date = '2027-01-01', due_date = '2027-01-09' WHERE id = ANY($1)",
				[[a, b]],
			);
			const rows = () =>
				q("SELECT * FROM cards WHERE workspace_id = $1 ORDER BY id", [
					fx.workspaceId,
				]);
			const before = await rows();
			await add(a, b);
			await remove(a, b);
			expect(await rows()).toEqual(before);
		});
	});

	describe("refusals", () => {
		afterEachNothingPublished();

		it("refuses a task that depends on itself", async () => {
			const a = await task("A");
			const res = await add(a, a);
			expect(res.status).toBe(400);
			expect(res.body.error).toBe("A task can't depend on itself.");
		});

		it("refuses tasks outside the project", async () => {
			const a = await task("A");
			const elsewhere = await insertProject("Elsewhere");
			const foreign = await insertCard(
				fx.foreignWorkspaceId,
				fx.foreignColumnId,
				"Foreign",
			);
			const gone = await task("Gone");
			await q("UPDATE cards SET deleted_at = now() WHERE id = $1", [gone]);
			for (const other of [
				await task("Other", { projectId: elsewhere }),
				await task("No project", { projectId: null }),
				foreign,
				gone,
				2_000_000_000,
			]) {
				for (const res of [await add(a, other), await add(other, a)]) {
					expect(res.status).toBe(400);
					expect(res.body.error).toBe("Both tasks must be in this project.");
				}
			}
		});

		it("answers 404 for projects the workspace does not have", async () => {
			const a = await task("A");
			const b = await task("B");
			const foreign = await insertProject("Foreign", fx.foreignWorkspaceId);
			const deleted = await insertProject("Deleted");
			await q("UPDATE tracker_projects SET deleted_at = now() WHERE id = $1", [
				deleted,
			]);
			for (const id of [foreign, deleted]) {
				expect((await request(app).get(path(id))).status).toBe(404);
				expect((await add(a, b, path(id))).status).toBe(404);
				expect((await remove(a, b, path(id))).status).toBe(404);
			}
		});

		it("refuses malformed and out-of-range ids", async () => {
			const a = await task("A");
			for (const bad of ["1", 1.5, 0, -1, null, undefined, 2_147_483_648]) {
				expect((await add(a, bad)).status).toBe(400);
				expect((await add(bad, a)).status).toBe(400);
			}
			for (const bad of ["x", "0", "2147483648"]) {
				expect((await request(app).get(path(bad))).status).toBe(400);
				expect((await remove(bad, a)).status).toBe(400);
				expect((await remove(a, bad)).status).toBe(400);
			}
		});

		function afterEachNothingPublished() {
			afterEach(async () => {
				expect(await stored()).toHaveLength(0);
				expect(await events()).toHaveLength(0);
				expect(mockPublishEvent).not.toHaveBeenCalled();
			});
		}
	});

	describe("loops", () => {
		it("refuses loops of two and three tasks", async () => {
			const [a, b, c] = [await task("A"), await task("B"), await task("C")];
			await add(a, b);
			await add(b, c);
			mockPublishEvent.mockClear();
			for (const res of [await add(b, a), await add(c, a)]) {
				expect(res.status).toBe(409);
				expect(res.body.code).toBe("dependency_cycle");
			}
			expect(await stored()).toHaveLength(2);
			expect(await events()).toHaveLength(2);
			expect(mockPublishEvent).not.toHaveBeenCalled();
			expect((await add(a, c)).status).toBe(201);
		});

		it("hides links of a deleted task and does not follow them", async () => {
			const [a, b, c] = [await task("A"), await task("B"), await task("C")];
			await add(a, b);
			await add(b, c);
			await q("UPDATE cards SET deleted_at = now() WHERE id = $1", [b]);
			expect(await list()).toEqual([]);
			expect((await add(c, a)).status).toBe(201);
		});
	});

	describe("races", () => {
		it("accepts only one of two opposing links added together", async () => {
			const a = await task("A");
			const b = await task("B");
			let both: Promise<{ status: number }[]> | undefined;
			await withHolder(async (holder) => {
				await holder.query(
					"SELECT id FROM tracker_projects WHERE id = $1 FOR UPDATE",
					[project],
				);
				both = Promise.all([add(a, b), add(b, a)]);
				await until(async () => (await lockWaiters("tracker_projects")) === 2);
			});
			const statuses = (await both!).map((res) => res.status).sort();
			expect(statuses).toEqual([201, 409]);
			expect(await stored()).toHaveLength(1);
		});

		it("never makes a card move wait for it", async () => {
			const a = await task("A");
			const b = await task("B");
			let adding: Promise<{ status: number }> | undefined;
			await withHolder(async (holder) => {
				await holder.query("SELECT id FROM cards WHERE id = $1 FOR UPDATE", [
					b,
				]);
				adding = add(a, b).then((res) => res);
				await until(() => retryDelay.mock.calls.length > 0);
				// What a reorder or card move locks next.
				await holder.query("SELECT id FROM cards WHERE id = $1 FOR UPDATE", [
					a,
				]);
				await holder.query(
					"SELECT id FROM workspaces WHERE id = $1 FOR KEY SHARE",
					[fx.workspaceId],
				);
				await holder.query("COMMIT");
			});
			expect((await adding!).status).toBe(201);
		});

		it("gives up when a task stays locked", async () => {
			retryDelay.mockResolvedValue(undefined);
			const a = await task("A");
			const b = await task("B");
			await withHolder(async (holder) => {
				await holder.query("SELECT id FROM cards WHERE id = $1 FOR UPDATE", [
					a,
				]);
				const res = await add(a, b);
				expect(res.status).toBe(409);
				expect(res.body.code).toBe("tasks_busy");
			});
			expect(await stored()).toHaveLength(0);
			expect(mockPublishEvent).not.toHaveBeenCalled();
		});
	});
});
