import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool } from "../../db/pool.js";
import {
	createScratchSchema,
	type ScratchSchema,
} from "../../db/scratch-schema-test-support.js";
import { listStars, setStar } from "./starred-data.js";

const schema = readFileSync(
	new URL("../../db/schema.sql", import.meta.url),
	"utf8",
);

describe.skipIf(!process.env.RUN_INTEGRATION)("personal starred boards", () => {
	let scratch: ScratchSchema;
	beforeAll(async () => {
		scratch = await createScratchSchema("starred");
		await scratch.client.query(schema);
		await scratch.client.query(schema);
	});
	afterAll(async () => {
		await scratch?.drop();
		await pool.end();
	});
	it("persists idempotently per user and immediately enforces membership", async () => {
		const q = scratch.client;
		const users = await q.query(
			`INSERT INTO users(username,display_name,password_hash) VALUES ($1,'Alice','x'),($2,'Bob','x') RETURNING id`,
			[randomUUID(), randomUUID()],
		);
		const [alice, bob] = users.rows.map((r) => r.id);
		const w = await q.query(
			`INSERT INTO workspaces(name,owner_user_id) VALUES ('Private board',$1) RETURNING id`,
			[alice],
		);
		const ws = w.rows[0].id;
		await q.query(
			`INSERT INTO workspace_members(workspace_id,user_id,role) VALUES ($1,$2,'owner'),($1,$3,'member')`,
			[ws, alice, bob],
		);
		expect(await setStar(q, alice, ws, "board", ws, true)).toBe(true);
		expect(await setStar(q, alice, ws, "board", ws, true)).toBe(true);
		expect(await listStars(q, alice, ws)).toEqual([
			{
				kind: "board",
				targetId: ws,
				workspaceId: ws,
				title: "Private board",
				href: "/board",
			},
		]);
		expect(await listStars(q, bob, ws)).toEqual([]);
		await q.query(`DELETE FROM workspace_members WHERE user_id=$1`, [alice]);
		expect(await listStars(q, alice, ws)).toEqual([]);
		expect(await setStar(q, alice, ws, "board", ws, true)).toBe(false);
		await q.query(
			`INSERT INTO workspace_members(workspace_id,user_id,role) VALUES ($1,$2,'owner')`,
			[ws, alice],
		);
		expect(await listStars(q, alice, ws)).toHaveLength(1);
		await setStar(q, alice, ws, "board", ws, false);
		expect(await listStars(q, alice, ws)).toEqual([]);
	});
});
