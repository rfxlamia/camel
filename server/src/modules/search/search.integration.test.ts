import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { applySchema } from "../../db/migrate.js";
import { pool } from "../../db/pool.js";
import {
	createScratchSchema,
	type ScratchSchema,
} from "../../db/scratch-schema-test-support.js";
import { searchTargets } from "./search-data.js";

describe.skipIf(!process.env.RUN_INTEGRATION)(
	"search authorized navigation targets",
	() => {
		let scratch: ScratchSchema,
			alice: number,
			bob: number,
			ws: number,
			projectId: number,
			taskId: number;
		beforeAll(async () => {
			scratch = await createScratchSchema("search");
			const q = scratch.client;
			await applySchema(q);
			const u = await q.query(
				`INSERT INTO users(username,display_name,password_hash) VALUES ($1,'Alice','x'),($2,'Bob','x') RETURNING id`,
				[randomUUID(), randomUUID()],
			);
			[alice, bob] = u.rows.map((r) => r.id);
			const w = await q.query(
				`INSERT INTO workspaces(name,owner_user_id) VALUES ('Search workspace',$1),('Other workspace',$2) RETURNING id`,
				[alice, bob],
			);
			ws = w.rows[0].id;
			await q.query(
				`INSERT INTO workspace_members(workspace_id,user_id,role) VALUES ($1,$2,'owner'),($3,$4,'owner')`,
				[ws, alice, w.rows[1].id, bob],
			);
			const p = await q.query(
				`INSERT INTO tracker_projects(workspace_id,name,position) VALUES ($1,'100% ready',0.5),($2,'100% private',0.5) RETURNING id`,
				[ws, w.rows[1].id],
			);
			projectId = p.rows[0].id;
			const st = await q.query(
				`INSERT INTO tracker_vocabularies(workspace_id,kind,name,position,colour,slot) VALUES ($1,'status','Todo',0.5,'#888','todo') RETURNING id`,
				[ws],
			);
			const c = await q.query(
				`INSERT INTO cards(workspace_id,column_id,status_id,key_number,title,position) VALUES ($1,NULL,$2,2,'Search task',0.5) RETURNING id`,
				[ws, st.rows[0].id],
			);
			taskId = c.rows[0].id;
		});
		afterAll(async () => {
			await scratch?.drop();
			await pool.end();
		});
		it("searches project titles and canonical task keys with working paths", async () => {
			expect(
				await searchTargets(scratch.client, alice, ws, "100% ready"),
			).toEqual([
				{
					kind: "project",
					targetId: projectId,
					workspaceId: ws,
					title: "100% ready",
					href: `/projects/${projectId}`,
				},
			]);
			expect(await searchTargets(scratch.client, alice, ws, "SW-2")).toEqual([
				{
					kind: "task",
					targetId: taskId,
					workspaceId: ws,
					title: "Search task",
					href: "/board?task=SW-2",
					columnId: null,
				},
			]);
			expect(await searchTargets(scratch.client, alice, ws, "XX-2")).toEqual(
				[],
			);
		});
		it("tells task rows apart by source so the focus picker can open them (#363)", async () => {
			const q = scratch.client;
			const {
				rows: [card],
			} = await q.query(
				`WITH col AS (
					INSERT INTO columns(workspace_id,board_id,title,position)
					VALUES ($1,NULL,'Board column',1) RETURNING id
				)
				INSERT INTO cards(workspace_id,column_id,status_id,key_number,title,position)
				SELECT $1,col.id,c.status_id,4,'Board focus target',1 FROM col, cards c WHERE c.id=$2
				RETURNING id`,
				[ws, taskId],
			);
			const [board] = await searchTargets(q, alice, ws, "Board focus target");
			expect(board).toMatchObject({
				kind: "task",
				targetId: card.id,
				columnId: expect.any(Number),
			});
			const [tracker] = await searchTargets(q, alice, ws, "Search task");
			expect(tracker).toMatchObject({ targetId: taskId, columnId: null });
			const [project] = await searchTargets(q, alice, ws, "100% ready");
			expect(project).not.toHaveProperty("source");
			await q.query("UPDATE cards SET deleted_at=now() WHERE id=$1", [card.id]);
		});
		it("excludes agent-board cards from task destinations", async () => {
			const q = scratch.client;
			await q.query(
				`WITH board AS (
					INSERT INTO agent_boards(workspace_id,user_id,template_id,original_intent,status)
					VALUES ($1,$2,'status-report','fixture','approved') RETURNING id
				), col AS (
					INSERT INTO columns(workspace_id,board_id,title,position)
					SELECT $1,id,'Agent column',1 FROM board RETURNING id
				)
				INSERT INTO cards(workspace_id,column_id,status_id,key_number,title,position)
				SELECT $1,col.id,c.status_id,3,'Agent-only destination',1 FROM col, cards c WHERE c.id=$3`,
				[ws, alice, taskId],
			);
			expect(await searchTargets(q, alice, ws, "Agent-only")).toEqual([]);
		});
		it("enforces access, literal wildcard, and excludes deleted targets", async () => {
			expect(await searchTargets(scratch.client, bob, ws, "Search")).toEqual(
				[],
			);
			expect(await searchTargets(scratch.client, alice, ws, "%")).toHaveLength(
				1,
			);
			expect(
				await searchTargets(scratch.client, alice, ws, "' OR 1=1 --"),
			).toEqual([]);
			await scratch.client.query(
				`UPDATE tracker_projects SET deleted_at=now() WHERE id=$1`,
				[projectId],
			);
			expect(await searchTargets(scratch.client, alice, ws, "ready")).toEqual(
				[],
			);
			await scratch.client.query(
				`UPDATE cards SET deleted_at=now() WHERE id=$1`,
				[taskId],
			);
			expect(await searchTargets(scratch.client, alice, ws, "SW-2")).toEqual(
				[],
			);
		});
		it("bounds and deterministically orders matches", async () => {
			await scratch.client.query(
				`INSERT INTO tracker_projects(workspace_id,name,position) SELECT $1,'item '||lpad(g::text,2,'0'),g/100.0 FROM generate_series(1,30) AS g`,
				[ws],
			);
			const first = await searchTargets(scratch.client, alice, ws, "item");
			expect(first).toHaveLength(25);
			expect(first[0].title).toBe("item 01");
			expect(await searchTargets(scratch.client, alice, ws, "item")).toEqual(
				first,
			);
		});
		it("ranks exact keys ahead of 25 title matches and keeps foreign-prefix title matches", async () => {
			await scratch.client.query(
				"UPDATE cards SET deleted_at=NULL WHERE id=$1",
				[taskId],
			);
			await scratch.client.query(
				`INSERT INTO tracker_projects(workspace_id,name,position) SELECT $1,'Crowd SW-2 XX-2 '||g,g/100.0 FROM generate_series(1,30) AS g`,
				[ws],
			);
			for (const term of ["2", "SW-2"]) {
				const results = await searchTargets(scratch.client, alice, ws, term);
				expect(results).toHaveLength(25);
				expect(results[0]).toMatchObject({ kind: "task", targetId: taskId });
			}
			const foreign = await searchTargets(scratch.client, alice, ws, "XX-2");
			expect(foreign).toHaveLength(25);
			expect(foreign.every((result) => result.kind === "project")).toBe(true);
		});
	},
);
