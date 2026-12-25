// Shared setup of the past-figures integration suites (#555). The suite mocks
// Redis and realtime itself, because vi.mock is hoisted per test file.
import cookieParser from "cookie-parser";
import express from "express";
import request from "supertest";
import { expect } from "vitest";
import type { MetricsHistoryBucket } from "../../core/metrics.js";
import {
	type CollabFixture,
	insertCard,
	setupCollabFixture,
} from "../../db/collab-fixture.test-support.js";
import { pool } from "../../db/pool.js";
import { createErrorHandler } from "../../middleware/error-handler.js";
import { cardsDeleteRouter } from "./cards-delete.js";
import { columnsRouter } from "./columns.js";
import { metricsRouter } from "./metrics.js";

export function createPastFiguresHarness(base: number) {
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
			const res = await request(app).delete(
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
