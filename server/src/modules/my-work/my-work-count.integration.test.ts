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
import { countAssignedActiveTasks } from "./my-work-count.js";
import { createMyWorkRouter } from "./my-work-router.js";

describe.skipIf(!process.env.RUN_INTEGRATION)("My Work global count", () => {
	let scratch: ScratchSchema,
		executor: Kysely<DB>,
		alice: number,
		bob: number,
		ws1: number,
		ws2: number,
		activeStatus: number,
		doneStatus: number,
		firstCard: number;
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
		scratch = await createScratchSchema("my_work_count");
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
		const workspaces = await q.query(
			`INSERT INTO workspaces(name,owner_user_id) VALUES ('One',$1),('Two',$1),('Private',$2) RETURNING id`,
			[alice, bob],
		);
		[ws1, ws2] = workspaces.rows.map((r) => r.id);
		const privateWs = workspaces.rows[2].id;
		await q.query(
			`INSERT INTO workspace_members(workspace_id,user_id,role) VALUES ($1,$2,'owner'),($3,$2,'owner'),($4,$5,'owner'),($1,$5,'member')`,
			[ws1, alice, ws2, privateWs, bob],
		);
		const statuses = await q.query(
			`INSERT INTO tracker_vocabularies(workspace_id,kind,name,position,colour,slot,category) VALUES ($1,'status','Todo',0.1,'#888','todo',NULL),($1,'status','Done',0.2,'#888','done',NULL),($1,'status','Canceled',0.3,'#888','canceled','canceled') RETURNING id`,
			[ws1],
		);
		[activeStatus, doneStatus] = statuses.rows.map((r) => r.id);
		const col = await q.query(
			`INSERT INTO columns(workspace_id,title,position) VALUES ($1,'Todo',0.5) RETURNING id`,
			[ws1],
		);
		const cards = await q.query(
			`INSERT INTO cards(workspace_id,column_id,status_id,key_number,title,position) SELECT $1,CASE WHEN g%2=0 THEN $2::integer ELSE NULL::integer END,$3,g,'Task '||g,g/100.0 FROM generate_series(1,60) g RETURNING id`,
			[ws1, col.rows[0].id, activeStatus],
		);
		firstCard = cards.rows[0].id;
		await q.query(
			`INSERT INTO card_assignees(card_id,user_id) SELECT id,$1 FROM cards WHERE workspace_id=$2`,
			[alice, ws1],
		);
		await q.query(
			`INSERT INTO card_assignees(card_id,user_id) VALUES ($1,$2)`,
			[firstCard, bob],
		);
		for (const [workspaceId, count] of [
			[ws2, 4],
			[privateWs, 3],
		]) {
			const st = await q.query(
				`INSERT INTO tracker_vocabularies(workspace_id,kind,name,position,colour,slot) VALUES ($1,'status','Todo',0.1,'#888','todo') RETURNING id`,
				[workspaceId],
			);
			const more = await q.query(
				`INSERT INTO cards(workspace_id,status_id,key_number,title,position) SELECT $1,$2,g,'Extra',g/100.0 FROM generate_series(1,$3::int) g RETURNING id`,
				[workspaceId, st.rows[0].id, count],
			);
			await q.query(
				`INSERT INTO card_assignees(card_id,user_id) SELECT unnest($1::int[]),$2`,
				[more.rows.map((r) => r.id), alice],
			);
		}
		const excluded = await q.query(
			`INSERT INTO cards(workspace_id,status_id,key_number,title,position,deleted_at) VALUES ($1,$2,61,'Done',0.61,NULL),($1,$3,62,'Canceled',0.62,NULL),($1,$4,63,'Deleted',0.63,now()) RETURNING id`,
			[ws1, doneStatus, statuses.rows[2].id, activeStatus],
		);
		await q.query(
			`INSERT INTO card_assignees(card_id,user_id) SELECT unnest($1::int[]),$2`,
			[excluded.rows.map((r) => r.id), alice],
		);
		app.use(createMyWorkRouter({ dbExec: executor }));
	});
	afterAll(async () => {
		await executor?.destroy();
		await scratch?.drop();
		await pool.end();
	});
	it("counts beyond pagination across accessible workspaces, independent of filters and user input", async () => {
		expect(await countAssignedActiveTasks(executor, alice)).toBe(64);
		expect(await countAssignedActiveTasks(executor, bob)).toBe(1);
		currentUser = alice;
		const response = await request(app).get(
			`/count?workspaceId=999&scope=all&q=none&source=tracker&limit=1&userId=${bob}`,
		);
		expect(response.status).toBe(200);
		expect(response.body).toMatchObject({ count: 64 });
		currentUser = null;
		expect((await request(app).get("/count")).status).toBe(401);
	});
	it("updates after status, assignment and membership changes", async () => {
		await scratch.client.query(`UPDATE cards SET status_id=$1 WHERE id=$2`, [
			doneStatus,
			firstCard,
		]);
		expect(await countAssignedActiveTasks(executor, alice)).toBe(63);
		await scratch.client.query(
			`DELETE FROM card_assignees WHERE user_id=$1 AND card_id=(SELECT id FROM cards WHERE workspace_id=$2 AND status_id=$3 AND deleted_at IS NULL ORDER BY id DESC LIMIT 1)`,
			[alice, ws1, activeStatus],
		);
		expect(await countAssignedActiveTasks(executor, alice)).toBe(62);
		await scratch.client.query(
			`DELETE FROM workspace_members WHERE workspace_id=$1 AND user_id=$2`,
			[ws2, alice],
		);
		expect(await countAssignedActiveTasks(executor, alice)).toBe(58);
	});
	it("excludes assigned agent cards and cards without keys", async () => {
		const q = scratch.client;
		const before = await countAssignedActiveTasks(executor, bob);
		await q.query(
			`WITH board AS (
				INSERT INTO agent_boards(workspace_id,user_id,template_id,original_intent,status)
				VALUES ($1,$2,'status-report','fixture','approved') RETURNING id
			), col AS (
				INSERT INTO columns(workspace_id,board_id,title,position)
				SELECT $1,id,'Agent column',1 FROM board RETURNING id
			), excluded AS (
				INSERT INTO cards(workspace_id,column_id,status_id,key_number,title,position)
				SELECT $1,id,$3::integer,64,'Agent task',1 FROM col
				UNION ALL SELECT $1,NULL,$3,NULL,'Keyless task',2
				RETURNING id
			)
			INSERT INTO card_assignees(card_id,user_id) SELECT id,$2 FROM excluded`,
			[ws1, bob, activeStatus],
		);
		expect(await countAssignedActiveTasks(executor, bob)).toBe(before);
	});
});
