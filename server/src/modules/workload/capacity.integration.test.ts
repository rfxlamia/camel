import { randomUUID } from "node:crypto";
import { Kysely, PostgresDialect } from "kysely";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { config } from "../../config.js";
import { applySchema } from "../../db/migrate.js";
import { pool } from "../../db/pool.js";
import {
	createScratchSchema,
	type ScratchSchema,
} from "../../db/scratch-schema-test-support.js";
import type { DB } from "../../db/types.js";
import { getCapacityReport } from "./capacity-report.js";
import {
	addAvailability,
	deleteAvailability,
	listWeeklyHours,
	setWeeklyMinutes,
} from "./capacity-store.js";

describe.skipIf(!process.env.RUN_INTEGRATION)("member capacity", () => {
	let scratch: ScratchSchema;
	let executor: Kysely<DB>;
	let ws: number;
	let otherWs: number;
	let alice: number;
	let bob: number;

	beforeAll(async () => {
		scratch = await createScratchSchema("capacity");
		const q = scratch.client;
		await applySchema(q);
		// The migration runs on every deploy.
		await applySchema(q);
		executor = new Kysely<DB>({
			dialect: new PostgresDialect({
				pool: new pg.Pool({
					connectionString: config.DATABASE_URL,
					options: `-csearch_path=${scratch.schema}`,
				}),
			}),
		});
		const users = await q.query(
			`INSERT INTO users(username,display_name,password_hash)
       VALUES ($1,'Alice','x'),($2,'Bob','x') RETURNING id`,
			[randomUUID(), randomUUID()],
		);
		[alice, bob] = users.rows.map((r) => r.id);
		const workspaces = await q.query(
			`INSERT INTO workspaces(name,owner_user_id) VALUES ('Team',$1),('Other',$1) RETURNING id`,
			[alice],
		);
		[ws, otherWs] = workspaces.rows.map((r) => r.id);
		await q.query(
			`INSERT INTO workspace_members(workspace_id,user_id,role)
       VALUES ($1,$2,'owner'),($1,$3,'member'),($4,$3,'owner')`,
			[ws, alice, bob, otherWs],
		);
	});

	afterAll(async () => {
		await executor?.destroy();
		await scratch?.drop();
		await pool.end();
	});

	const hours = async (workspaceId: number) =>
		new Map(
			(await listWeeklyHours(executor, workspaceId)).map((m) => [
				m.userId,
				m.weeklyMinutes,
			]),
		);

	it("keeps none, zero and a value apart, per workspace", async () => {
		expect((await hours(ws)).get(bob)).toBeNull();
		await setWeeklyMinutes(executor, ws, bob, 0);
		expect((await hours(ws)).get(bob)).toBe(0);
		await setWeeklyMinutes(executor, ws, bob, 1200);
		expect((await hours(ws)).get(bob)).toBe(1200);
		expect((await hours(otherWs)).get(bob)).toBeNull();
		await setWeeklyMinutes(executor, ws, bob, null);
		expect((await hours(ws)).get(bob)).toBeNull();
	});

	it("reads exceptions as the same calendar days, per owner", async () => {
		const id = await addAvailability(executor, ws, bob, {
			startDate: "2026-12-14",
			endDate: "2026-12-15",
			dailyMinutes: 0,
		});
		await setWeeklyMinutes(executor, ws, bob, 2400);
		await scratch.client.query(
			"INSERT INTO workspace_settings(workspace_id,timezone) VALUES ($1,'Asia/Jakarta')",
			[ws],
		);
		// Sunday evening in UTC is already Monday 14 December in Jakarta.
		const now = new Date("2026-12-13T20:00:00Z");
		const report = await getCapacityReport(executor, ws, { now });
		expect(report.week).toEqual({ from: "2026-12-14", to: "2026-12-20" });
		expect(report.members.find((m) => m.userId === bob)).toEqual({
			userId: bob,
			weeklyMinutes: 2400,
			capacityMinutes: 1440,
			unavailable: false,
			plannedMinutes: 0,
			unscheduledMinutes: 0,
			overdueMinutes: 0,
			unestimated: 0,
			overloaded: false,
			focus: null,
			exceptions: [
				{ id, startDate: "2026-12-14", endDate: "2026-12-15", dailyMinutes: 0 },
			],
		});
		const utcWeek = await getCapacityReport(executor, otherWs, { now });
		expect(utcWeek.week.from).toBe("2026-12-07");

		expect(await deleteAvailability(executor, ws, alice, id)).toBe(false);
		expect(await deleteAvailability(executor, otherWs, bob, id)).toBe(false);
		expect(await deleteAvailability(executor, ws, bob, id)).toBe(true);
	});

	it("drops the hours of a member who leaves", async () => {
		await setWeeklyMinutes(executor, ws, bob, 600);
		await addAvailability(executor, ws, bob, {
			startDate: "2026-12-14",
			endDate: "2026-12-15",
			dailyMinutes: 0,
		});
		await scratch.client.query(
			"DELETE FROM workspace_members WHERE workspace_id=$1 AND user_id=$2",
			[ws, bob],
		);
		expect((await hours(ws)).has(bob)).toBe(false);
		const left = await scratch.client.query(
			"SELECT 1 FROM member_availability WHERE user_id=$1",
			[bob],
		);
		expect(left.rowCount).toBe(0);
		await expect(
			setWeeklyMinutes(executor, ws, bob, 600),
		).rejects.toMatchObject({ code: "23503" });
	});
});
