import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { applySchema } from "../../db/migrate.js";
import { pool } from "../../db/pool.js";
import {
	createScratchSchema,
	type ScratchSchema,
} from "../../db/scratch-schema-test-support.js";
import { listStars, setStar } from "./starred-data.js";

describe.skipIf(!process.env.RUN_INTEGRATION)("personal starred boards", () => {
	let scratch: ScratchSchema;
	beforeAll(async () => {
		scratch = await createScratchSchema("starred");
		await applySchema(scratch.client);
		await applySchema(scratch.client);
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

		const project = await q.query(
			`INSERT INTO tracker_projects(workspace_id,name,position) VALUES ($1,'Project one',0.5) RETURNING id`,
			[ws],
		);
		const projectId = project.rows[0].id;
		expect(await setStar(q, alice, ws, "project", projectId, true)).toBe(true);
		expect(await setStar(q, alice, ws, "project", projectId, true)).toBe(true);
		expect(await listStars(q, alice, ws)).toEqual([
			{
				kind: "project",
				targetId: projectId,
				workspaceId: ws,
				title: "Project one",
				href: `/tracker/p/${projectId}`,
			},
		]);
		const other = await q.query(
			`INSERT INTO workspaces(name,owner_user_id) VALUES ('Other',$1) RETURNING id`,
			[alice],
		);
		await q.query(
			`INSERT INTO workspace_members(workspace_id,user_id,role) VALUES ($1,$2,'owner')`,
			[other.rows[0].id, alice],
		);
		expect(
			await setStar(q, alice, other.rows[0].id, "project", projectId, true),
		).toBe(false);
		await q.query(`UPDATE tracker_projects SET deleted_at=now() WHERE id=$1`, [
			projectId,
		]);
		expect(await listStars(q, alice, ws)).toEqual([]);

		expect(await setStar(q, alice, ws, "project", projectId, true)).toBe(false);
		const col = await q.query(
			`INSERT INTO columns(workspace_id,title,position,is_done) VALUES ($1,'Done',0.5,true) RETURNING id`,
			[ws],
		);
		const completed = await q.query(
			`INSERT INTO tracker_vocabularies(workspace_id,kind,name,position,colour,slot,category) VALUES ($1,'status','Completed',0.5,'#888','done','completed'),($1,'status','Canceled',0.7,'#888','canceled','canceled') RETURNING id`,
			[ws],
		);
		const board = await q.query(
			`INSERT INTO cards(workspace_id,column_id,status_id,key_number,title,position) VALUES ($1,$2,$3,1,'Board task',0.5) RETURNING id`,
			[ws, col.rows[0].id, completed.rows[0].id],
		);
		const tracker = await q.query(
			`INSERT INTO cards(workspace_id,column_id,status_id,key_number,title,position) VALUES ($1,NULL,$2,2,'Tracker task',0.5) RETURNING id`,
			[ws, completed.rows[1].id],
		);
		const boardId = board.rows[0].id,
			trackerId = tracker.rows[0].id;
		expect(await setStar(q, alice, ws, "task", boardId, true)).toBe(true);
		expect(await setStar(q, alice, ws, "task", trackerId, true)).toBe(true);
		expect((await listStars(q, alice, ws)).map((x) => x.href)).toEqual([
			`/board/card/${boardId}`,
			"/tracker/PB-2",
		]);
		expect(await listStars(q, bob, ws)).toEqual([]);
		expect(
			await setStar(q, alice, other.rows[0].id, "task", boardId, true),
		).toBe(false);
		const noKey = await q.query(
			`INSERT INTO cards(workspace_id,column_id,status_id,title,position) VALUES ($1,NULL,$2,'No key',0.9) RETURNING id`,
			[ws, completed.rows[0].id],
		);
		expect(await setStar(q, alice, ws, "task", noKey.rows[0].id, true)).toBe(
			false,
		);
		await q.query(
			`UPDATE workspaces SET name='Renamed workspace' WHERE id=$1`,
			[ws],
		);
		expect((await listStars(q, alice, ws))[1].href).toBe("/tracker/RW-2");
		await q.query(`UPDATE cards SET column_id=$1 WHERE id=$2`, [
			col.rows[0].id,
			trackerId,
		]);
		expect((await listStars(q, alice, ws))[1].href).toBe(
			`/board/card/${trackerId}`,
		);
		await setStar(q, alice, ws, "board", ws, true);
		await q.query(`UPDATE tracker_projects SET deleted_at=NULL WHERE id=$1`, [
			projectId,
		]);
		expect(await listStars(q, alice, ws)).toHaveLength(4);
		await setStar(q, alice, ws, "task", boardId, false);
		expect(await listStars(q, alice, ws)).toHaveLength(3);
		await q.query(`UPDATE cards SET deleted_at=now() WHERE id=$1`, [trackerId]);
		expect(await listStars(q, alice, ws)).toHaveLength(2);
		expect(await setStar(q, alice, ws, "task", trackerId, true)).toBe(false);
		await q.query(
			`DELETE FROM workspace_members WHERE workspace_id=$1 AND user_id=$2`,
			[ws, alice],
		);
		expect(await listStars(q, alice, ws)).toEqual([]);
	});
});
