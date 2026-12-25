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
import { loadActiveFocus } from "./active-focus.js";

describe.skipIf(!process.env.RUN_INTEGRATION)("active focus", () => {
	let scratch: ScratchSchema;
	let executor: Kysely<DB>;

	async function one(text: string, values: unknown[]): Promise<number> {
		return (await scratch.client.query(text, values)).rows[0].id;
	}

	beforeAll(async () => {
		scratch = await createScratchSchema("focusload");
		await applySchema(scratch.client);
		executor = new Kysely<DB>({
			dialect: new PostgresDialect({
				pool: new pg.Pool({
					connectionString: config.DATABASE_URL,
					options: `-csearch_path=${scratch.schema}`,
				}),
			}),
		});
	});

	afterAll(async () => {
		await executor?.destroy();
		await scratch?.drop();
		await pool.end();
	});

	it("names the item of each unfinished session", async () => {
		const user = () =>
			one(
				"INSERT INTO users(username,display_name,password_hash) VALUES ($1,'U','x') RETURNING id",
				[randomUUID()],
			);
		const users = [];
		for (let i = 0; i < 7; i++) users.push(await user());
		const workspace = () =>
			one(
				"INSERT INTO workspaces(name,owner_user_id) VALUES ('Team',$1) RETURNING id",
				[users[0]],
			);
		const ws = await workspace();
		const otherWs = await workspace();
		const status = await one(
			`INSERT INTO tracker_vocabularies(workspace_id,kind,name,position,colour,category)
       VALUES ($1,'status','Doing',1,'#888','started') RETURNING id`,
			[ws],
		);
		const agentBoard = await one(
			"INSERT INTO agent_boards(workspace_id,user_id,original_intent) VALUES ($1,$2,'Research') RETURNING id",
			[ws, users[0]],
		);
		const agentColumn = await one(
			"INSERT INTO columns(workspace_id,board_id,title,position) VALUES ($1,$2,'Run',1) RETURNING id",
			[ws, agentBoard],
		);
		let key = 0;
		const card = (columnId: number | null = null, deleted = false) =>
			one(
				`INSERT INTO cards(workspace_id,status_id,column_id,key_number,title,position,deleted_at)
         VALUES ($1,$2,$3,$4,'Item',random(),$5) RETURNING id`,
				[ws, status, columnId, ++key, deleted ? new Date() : null],
			);
		const session = (
			userId: number,
			taskId: number,
			state: string,
			workspaceId = ws,
		) =>
			scratch.client.query(
				`INSERT INTO focus_sessions(user_id,workspace_id,task_source,task_id,return_path,state,running_since)
         VALUES ($1,$2,'tracker',$3,'/',$4,$5)`,
				[
					userId,
					workspaceId,
					taskId,
					state,
					state === "running" ? new Date() : null,
				],
			);

		await session(users[0], await card(), "ready");
		await session(users[1], await card(), "running");
		await session(users[2], await card(), "paused");
		await session(users[3], await card(), "finished");
		await session(users[4], await card(null, true), "paused");
		await session(users[5], await card(agentColumn), "paused");
		await session(users[6], await card(), "paused", otherWs);

		const focus = await loadActiveFocus(executor, ws);

		expect([...focus.keys()].sort((a, b) => a - b)).toEqual(users.slice(0, 3));
		expect(focus.get(users[1])).toEqual({
			key: expect.stringMatching(/-2$/),
			title: "Item",
		});
	});
});
