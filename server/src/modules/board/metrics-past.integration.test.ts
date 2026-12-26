// #555: past figures stay when a Task is deleted, restored, converted or
// destroyed. Restore, conversion and purge do not exist yet (#556, #557, #559),
// so their rows are changed directly.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/board/metrics-past.integration.test.ts
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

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

import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import type { MetricsHistoryBucket } from "../../core/metrics.js";
import {
	type CollabFixture,
	dropCollabWorkspaces,
	insertCard,
	setupCollabFixture,
} from "../../db/collab-fixture.test-support.js";
import { pool } from "../../db/pool.js";
import { deleteColumnAndCards } from "../../lib/delete-column.test-support.js";
import { insertSpareColumns } from "../../lib/spare-columns.test-support.js";
import { createErrorHandler } from "../../middleware/error-handler.js";
import { cardsDeleteRouter } from "./cards-delete.js";
import { columnsRouter } from "./columns.js";
import { metricsRouter } from "./metrics.js";

function createPastFiguresHarness(base: number) {
	let fixture: CollabFixture;
	const app = express();
	app.use(express.json());
	app.use(cookieParser());
	app.use((req, _res, next) => {
		req.user = {
			...fixture.member,
			email: "",
			emailVerified: true,
			needsUsername: false,
		};
		next();
	});
	app.use("/workspaces/:workspaceId", metricsRouter);
	app.use("/workspaces/:workspaceId", cardsDeleteRouter);
	app.use("/workspaces/:workspaceId", columnsRouter);
	app.use(createErrorHandler());

	const get = async (path: string) => {
		const res = await request(app).get(`/workspaces/${base}${path}`);
		expect(res.status).toBe(200);
		return res.body;
	};
	// Bucket starts move with the clock; the figures do not.
	const figures = (buckets: MetricsHistoryBucket[]) =>
		buckets.map(({ weekStart: _weekStart, ...rest }) => rest);
	return {
		get,
		app,
		setup: async () => {
			fixture = await setupCollabFixture(base);
			return fixture;
		},
		get fixture() {
			return fixture;
		},
		/** A board Task with timestamps given in days before now. */
		async task(
			createdAgo: number,
			startedAgo: number | null,
			doneAgo: number | null,
		) {
			const id = await insertCard(base, fixture.columnId);
			await pool.query(
				`UPDATE cards SET
				   created_at = now() - make_interval(days => $2),
				   started_at = now() - make_interval(days => $3),
				   done_at = now() - make_interval(days => $4)
				 WHERE id = $1`,
				[id, createdAgo, startedAgo, doneAgo],
			);
			return id;
		},
		async remove(id: number) {
			const res = await request(app).delete(`/workspaces/${base}/cards/${id}`);
			expect(res.status).toBe(204);
		},
		async removeColumn() {
			// The fixture column is the only Backlog, which stays (#472).
			await insertSpareColumns(base);
			const res = await deleteColumnAndCards(
				app,
				`/workspaces/${base}/columns/${fixture.columnId}`,
			);
			expect(res.status).toBe(204);
		},
		/** Runs statements past the rules that fix a card's type (#556). */
		async convert(
			statements: [string, unknown[]][],
			disabled = ["cards_check_epic", "cards_check_subtask"],
		) {
			const client = await pool.connect();
			try {
				await client.query("BEGIN");
				for (const name of disabled)
					await client.query(`ALTER TABLE cards DISABLE TRIGGER ${name}`);
				for (const [text, params] of statements)
					await client.query(text, params);
				await client.query("SET CONSTRAINTS ALL IMMEDIATE");
				for (const name of disabled)
					await client.query(`ALTER TABLE cards ENABLE TRIGGER ${name}`);
				await client.query("COMMIT");
			} finally {
				await client.query("ROLLBACK").catch(() => undefined);
				client.release();
			}
		},
		/** A deletion as one made before periods were recorded. */
		async deletedEarlier(id: number, daysAgo: number) {
			await this.convert(
				[
					[
						"UPDATE cards SET deleted_at = now() - make_interval(days => $2) WHERE id = $1",
						[id, daysAgo],
					],
				],
				["cards_record_flow_absence_update"],
			);
		},
		/** The past figures as the routes show them. */
		async snapshot() {
			const all = await get("/metrics");
			const week = await get("/metrics?windowDays=7");
			const history = figures((await get("/metrics/history?weeks=4")).weeks);
			return {
				all,
				week,
				throughput: history.map((b) => b.throughput),
				wip: history.map((b) => b.wipCount),
				history,
			};
		},
	};
}

const BASE = 3301;
const h = createPastFiguresHarness(BASE);

const run = (text: string, ...params: unknown[]) => pool.query(text, params);
const restore = (id: number) =>
	run("UPDATE cards SET deleted_at = NULL WHERE id = $1", id);
const periods = async (workspaceId: number) =>
	(
		await run(
			"SELECT count(*)::int AS n FROM card_flow_absences WHERE workspace_id = $1",
			workspaceId,
		)
	).rows[0].n;

const toSubtask = (id: number, parent: number): [string, unknown[]] => [
	"UPDATE cards SET item_type = 'subtask', parent_id = $2 WHERE id = $1",
	[id, parent],
];
const toEpic = (id: number, project: number): [string, unknown[]] => [
	`UPDATE cards SET item_type = 'epic', parent_id = NULL, project_id = $2,
	   column_id = NULL WHERE id = $1`,
	[id, project],
];

describe.skipIf(!process.env.RUN_INTEGRATION)("past figures (#555)", () => {
	beforeEach(async () => {
		await h.setup();
	});

	afterAll(async () => {
		await dropCollabWorkspaces(BASE);
		await pool.end();
	});

	it("scopes flow and history by current project and retains known ownership after purge", async () => {
		const {
			rows: [a, b],
		} = await run(
			"INSERT INTO tracker_projects(workspace_id,name,position) VALUES ($1,'A',1),($1,'B',2) RETURNING id",
			BASE,
		);
		const id = await h.task(5, 4, 2);
		await h.task(5, 4, 2);
		const assign = (project: number | null) =>
			run("UPDATE cards SET project_id=$2 WHERE id=$1", id, project);
		const check = async (project: number, n: number) => {
			expect((await h.get(`/metrics?projectId=${project}`)).throughput).toBe(n);
			expect(
				(await h.get(`/metrics/history?weeks=1&projectId=${project}`)).weeks[0]
					.throughput,
			).toBe(n);
		};
		for (const path of ["metrics", "metrics/history"])
			await request(h.app)
				.get(`/workspaces/${BASE}/${path}?projectId=-1`)
				.expect(400);
		await assign(a.id);
		await check(a.id, 1);
		await h.remove(id);
		await check(a.id, 1);
		await restore(id);
		await assign(null);
		await check(a.id, 0);
		await assign(b.id);
		await check(b.id, 1);
		await h.remove(id);
		await run("DELETE FROM cards WHERE id=$1", id);
		await check(a.id, 0);
		await check(b.id, 1);
		await run(
			"UPDATE card_flow_absences SET project_id=NULL WHERE card_id=$1",
			id,
		);
		await check(b.id, 0);
		expect((await h.get("/metrics")).throughput).toBe(2);
	});

	it("keeps completions of deleted Tasks, in past weeks and the newest", async () => {
		const lastWeek = await h.task(20, 16, 10);
		const thisWeek = await h.task(5, 4, 2);
		const before = await h.snapshot();
		expect(before.throughput).toEqual([0, 0, 1, 1]);

		await h.remove(lastWeek);
		await h.remove(thisWeek);

		expect(await h.snapshot()).toEqual(before);
	});

	it("drops deleted open work from current figures only", async () => {
		const open = await h.task(30, 16, null);
		const before = await h.snapshot();
		expect(before.all.wipCount).toBe(1);
		expect(before.wip).toEqual([0, 1, 1, 1]);

		await h.remove(open);
		const after = await h.snapshot();

		expect(after.all.wipCount).toBe(0);
		expect(after.wip).toEqual([0, 1, 1, 0]);
		expect(after.throughput).toEqual(before.throughput);
	});

	it("counts Tasks deleted with no record but their row, and only Tasks", async () => {
		const id = await h.task(20, 16, 10);
		await pool.query("UPDATE cards SET deleted_at = now() WHERE id = $1", [id]);
		// A deleted column-less item never was a board figure.
		const unplaced = await insertCard(BASE, null);
		await run(
			"UPDATE cards SET done_at = now(), deleted_at = now() WHERE id = $1",
			unplaced,
		);

		expect((await h.snapshot()).all.throughput).toBe(1);
	});

	it("keeps the weeks a restored Task was away as they were", async () => {
		const open = await h.task(30, 30, null);
		await h.deletedEarlier(open, 16);
		const deleted = await h.snapshot();
		expect(deleted.wip).toEqual([1, 0, 0, 0]);

		await restore(open);

		const restored = await h.snapshot();
		expect(restored.wip).toEqual([1, 0, 0, 1]);
		expect(restored.all.wipCount).toBe(1);
	});

	it("counts once after delete and restore, twice over", async () => {
		const id = await h.task(30, 25, 10);
		const before = await h.snapshot();

		for (let i = 0; i < 2; i++) {
			await h.remove(id);
			await restore(id);
		}

		expect(await h.snapshot()).toEqual(before);
	});

	it("keeps the completion when the restore itself clears it", async () => {
		const id = await h.task(30, 25, 10);
		const before = await h.snapshot();
		await h.remove(id);

		await run(
			"UPDATE cards SET deleted_at = NULL, done_at = NULL WHERE id = $1",
			id,
		);

		const after = await h.snapshot();
		expect(after.throughput).toEqual(before.throughput);
		expect(after.wip.slice(0, 3)).toEqual(before.wip.slice(0, 3));
	});

	it("drops the completion when a member reopens a restored Task", async () => {
		const id = await h.task(30, 25, 10);
		const before = await h.snapshot();
		await h.remove(id);
		await restore(id);

		await run("UPDATE cards SET done_at = NULL WHERE id = $1", id);

		const after = await h.snapshot();
		expect(after.all.throughput).toBe(0);
		expect(after.all.wipCount).toBe(1);
		expect(after.wip.slice(0, 3)).toEqual(before.wip.slice(0, 3));
	});

	it("moves the one completion when a restored Task is completed again", async () => {
		const id = await h.task(30, 25, 10);
		await h.remove(id);
		await restore(id);

		await run("UPDATE cards SET done_at = NULL WHERE id = $1", id);
		await run("UPDATE cards SET done_at = now() WHERE id = $1", id);

		const after = await h.snapshot();
		expect(after.throughput).toEqual([0, 0, 0, 1]);
		expect(after.all.throughput).toBe(1);
	});

	it("keeps figures through Task to Subtask, Epic and back", async () => {
		const parent = await h.task(1, null, null);
		const done = await h.task(30, 25, 10);
		const open = await h.task(30, 25, null);
		const before = await h.snapshot();
		const project = (
			await run(
				`INSERT INTO tracker_projects (workspace_id, name, position)
				 VALUES ($1, 'P', 1) RETURNING id`,
				BASE,
			)
		).rows[0].id;
		const away = async () => {
			const now = await h.snapshot();
			expect(now.throughput).toEqual(before.throughput);
			expect(now.wip.slice(0, 3)).toEqual(before.wip.slice(0, 3));
			expect(now.wip[3]).toBe(0);
			expect(now.all.wipCount).toBe(0);
		};

		await h.convert([toSubtask(done, parent), toSubtask(open, parent)]);
		await away();
		// Reopened and completed again while not a Task.
		await run("UPDATE cards SET done_at = NULL WHERE id = $1", done);
		await run("UPDATE cards SET done_at = now() WHERE id = $1", done);
		await away();
		await h.convert([toEpic(done, project), toEpic(open, project)]);
		await away();

		await h.convert(
			[done, open].map((id): [string, unknown[]] => [
				`UPDATE cards SET item_type = 'task', project_id = NULL,
				   column_id = $2 WHERE id = $1`,
				[id, h.fixture.columnId],
			]),
		);
		expect(await h.snapshot()).toEqual(before);
	});

	it("gives past weeks nothing of an item that becomes a Task", async () => {
		const parent = await h.task(1, null, null);
		const id = await insertCard(BASE, h.fixture.columnId);
		await h.convert([toSubtask(id, parent)]);
		await run(
			`UPDATE cards SET created_at = now() - interval '30 days',
			   started_at = now() - interval '25 days',
			   done_at = now() - interval '10 days' WHERE id = $1`,
			id,
		);
		// As a Subtask that never was a Task.
		await run("DELETE FROM card_flow_absences WHERE card_id = $1", id);
		const before = await h.snapshot();

		await h.convert([
			[
				"UPDATE cards SET item_type = 'task', parent_id = NULL WHERE id = $1",
				[id],
			],
		]);

		expect(await h.snapshot()).toEqual(before);
	});

	it("keeps a completion when a card deleted earlier changes type", async () => {
		const parent = await h.task(1, null, null);
		const id = await h.task(30, 25, 10);
		await h.deletedEarlier(id, 9);
		const before = await h.snapshot();

		await h.convert([toSubtask(id, parent)]);

		expect(await h.snapshot()).toEqual(before);
	});

	it("keeps figures when a column deletion deletes cards", async () => {
		await h.task(30, 25, 10);
		const gone = await h.task(30, 30, null);
		await h.deletedEarlier(gone, 16);
		const before = await h.snapshot();
		expect(before.wip).toEqual([2, 1, 0, 0]);

		await h.removeColumn();

		expect(await h.snapshot()).toEqual(before);
	});

	it("keeps figures when card rows are destroyed outright", async () => {
		const done = await h.task(30, 25, 10);
		const gone = await h.task(30, 30, null);
		await h.deletedEarlier(gone, 16);
		const before = await h.snapshot();

		await run("DELETE FROM card_events WHERE card_id = ANY($1)", [done, gone]);
		await run("DELETE FROM cards WHERE id = ANY($1)", [done, gone]);

		expect(await h.snapshot()).toEqual(before);
	});

	it("keeps figures through a purge, scrubbed or destroyed", async () => {
		const id = await h.task(30, 25, 10);
		await h.remove(id);
		const before = await h.snapshot();

		await run(
			"UPDATE cards SET title = '', description = '' WHERE id = $1",
			id,
		);
		expect(await h.snapshot()).toEqual(before);
		await run("DELETE FROM card_events WHERE card_id = $1", id);
		await run("DELETE FROM cards WHERE id = $1", id);
		expect(await h.snapshot()).toEqual(before);
	});

	it("leaves nothing behind when a workspace is deleted", async () => {
		const other = h.fixture.foreignWorkspaceId;
		const gone = await insertCard(other, h.fixture.foreignColumnId);
		await run("UPDATE cards SET deleted_at = now() WHERE id = $1", gone);
		await insertCard(other, h.fixture.foreignColumnId);
		expect(await periods(other)).toBe(1);

		await run("DELETE FROM workspaces WHERE id = $1", other);

		expect(await periods(other)).toBe(0);
	});
});
