import { randomUUID } from "node:crypto";
import express from "express";
import { Kysely, PostgresDialect } from "kysely";
import pg from "pg";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { config } from "../../config.js";
import { applySchema } from "../../db/migrate.js";
import { pool } from "../../db/pool.js";
import {
	createScratchSchema,
	type ScratchSchema,
} from "../../db/scratch-schema-test-support.js";
import type { DB } from "../../db/types.js";
import { summarizeAssignedActiveTasks } from "./my-work-count.js";
import { createMyWorkRouter } from "./my-work-router.js";

// Three workspaces: UTC by default (no settings row), UTC+14 and UTC-11.
// Those two are 25 hours apart, so at any moment at least one of them sits on
// a different calendar day than UTC and proves the workspace timezone is used.
describe.skipIf(!process.env.RUN_INTEGRATION)("My Work nudge summary", () => {
	let scratch: ScratchSchema, executor: Kysely<DB>, alice: number, bob: number;
	let today: { utc: string; plus14: string; minus11: string; utcPlus6: string };
	let currentUser: number | null = null;
	const app = express();
	app.use((req, _res, next) => {
		if (currentUser !== null)
			req.user = {
				id: currentUser,
				username: "fixture",
				displayName: "Fixture",
				email: "fixture@example.test",
				emailVerified: true,
				needsUsername: false,
			};
		next();
	});

	beforeAll(async () => {
		scratch = await createScratchSchema("my_work_nudge");
		const q = scratch.client;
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
			`INSERT INTO users(username,display_name,password_hash) VALUES ($1,'Alice','x'),($2,'Bob','x') RETURNING id`,
			[randomUUID(), randomUUID()],
		);
		[alice, bob] = users.rows.map((r) => r.id);
		const ws = await q.query(
			`INSERT INTO workspaces(name,owner_user_id) VALUES ('Utc',$1),('Plus14',$1),('Minus11',$1) RETURNING id`,
			[alice],
		);
		const [wsUtc, wsPlus, wsMinus] = ws.rows.map((r) => r.id);
		await q.query(
			`INSERT INTO workspace_members(workspace_id,user_id,role) VALUES ($1,$4,'owner'),($2,$4,'owner'),($3,$4,'owner'),($1,$5,'member')`,
			[wsUtc, wsPlus, wsMinus, alice, bob],
		);
		await q.query(
			`INSERT INTO workspace_settings(workspace_id,timezone) VALUES ($1,'Pacific/Kiritimati'),($2,'Pacific/Pago_Pago')`,
			[wsPlus, wsMinus],
		);
		const dates = await q.query(
			`SELECT (now() AT TIME ZONE 'UTC')::date::text AS utc,
				(now() AT TIME ZONE 'Pacific/Kiritimati')::date::text AS plus14,
				(now() AT TIME ZONE 'Pacific/Pago_Pago')::date::text AS minus11,
				((now() AT TIME ZONE 'UTC')::date + 6)::text AS "utcPlus6"`,
		);
		today = dates.rows[0];

		const statusFor = async (workspaceId: number) => {
			const st = await q.query(
				`INSERT INTO tracker_vocabularies(workspace_id,kind,name,position,colour,slot) VALUES ($1,'status','Todo',0.1,'#888','todo'),($1,'status','Done',0.2,'#888','done') RETURNING id`,
				[workspaceId],
			);
			const col = await q.query(
				`INSERT INTO columns(workspace_id,title,position) VALUES ($1,'Todo',0.5) RETURNING id`,
				[workspaceId],
			);
			return {
				todo: st.rows[0].id,
				done: st.rows[1].id,
				column: col.rows[0].id,
			};
		};
		let key = 0;
		const card = async (
			workspaceId: number,
			s: { todo: number; done: number; column: number },
			opts: {
				due?: string;
				trackerEnd?: string;
				done?: boolean;
				assignee?: number;
			},
		) => {
			key += 1;
			const tracker = opts.trackerEnd !== undefined;
			const row = await q.query(
				`INSERT INTO cards(workspace_id,column_id,status_id,key_number,title,position,due_date,end_date)
				 VALUES ($1,$2,$3,$4::int,'Task',$4::int/100.0,$5::date,$6::date) RETURNING id`,
				[
					workspaceId,
					tracker ? null : s.column,
					opts.done ? s.done : s.todo,
					key,
					opts.due ?? null,
					opts.trackerEnd ?? null,
				],
			);
			await q.query(
				`INSERT INTO card_assignees(card_id,user_id) VALUES ($1,$2)`,
				[row.rows[0].id, opts.assignee ?? alice],
			);
		};
		const shift = async (date: string, days: number) =>
			(await q.query(`SELECT ($1::date + $2::int)::text AS d`, [date, days]))
				.rows[0].d as string;

		const sUtc = await statusFor(wsUtc);
		await card(wsUtc, sUtc, { due: await shift(today.utc, -1) }); // overdue
		await card(wsUtc, sUtc, { due: today.utc }); // due soon (today)
		await card(wsUtc, sUtc, { trackerEnd: today.utcPlus6 }); // due soon (tracker)
		await card(wsUtc, sUtc, { due: await shift(today.utc, 7) }); // outside window
		await card(wsUtc, sUtc, {}); // no due date
		await card(wsUtc, sUtc, { due: today.utc, done: true }); // finished
		const sPlus = await statusFor(wsPlus);
		await card(wsPlus, sPlus, { due: await shift(today.plus14, -1) }); // overdue there
		const sMinus = await statusFor(wsMinus);
		await card(wsMinus, sMinus, { due: today.minus11 }); // due soon there
		await card(wsUtc, sUtc, { assignee: bob });

		app.use(createMyWorkRouter({ dbExec: executor }));
	});

	afterAll(async () => {
		await executor?.destroy();
		await scratch?.drop();
		await pool.end();
	});

	it("counts overdue and due-this-week work per workspace timezone", async () => {
		const firstDue = [today.utc, today.minus11].sort()[0];
		expect(await summarizeAssignedActiveTasks(executor, alice)).toEqual({
			count: 7,
			nudge: { overdue: 2, dueSoon: 3, firstDue, lastDue: today.utcPlus6 },
		});
	});

	it("reports no due dates as zero with null dates", async () => {
		expect(await summarizeAssignedActiveTasks(executor, bob)).toEqual({
			count: 1,
			nudge: { overdue: 0, dueSoon: 0, firstDue: null, lastDue: null },
		});
	});

	it("serves the summary from GET /count for the signed-in user only", async () => {
		currentUser = bob;
		const response = await request(app).get(`/count?userId=${alice}`);
		expect(response.status).toBe(200);
		expect(response.body).toEqual({
			count: 1,
			nudge: { overdue: 0, dueSoon: 0, firstDue: null, lastDue: null },
		});
		currentUser = null;
	});
});
