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
import { listAgingItems, listOverdueItems } from "./workload-items.js";

/** 23:30 on 10 Dec in UTC, already 06:30 on 11 Dec in Jakarta. */
const NOW = new Date("2026-12-10T23:30:00Z");

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
/** A started_at that is `ms` past the 7-day limit at NOW. */
const pastLimit = (ms: number) => new Date(NOW.getTime() - WEEK_MS - ms);

interface CardOptions {
	workspace?: number;
	column?: number | null;
	status?: number;
	project?: number | null;
	due?: string | null;
	end?: string | null;
	started?: Date | null;
	done?: string | null;
	deleted?: boolean;
	unkeyed?: boolean;
}

describe.skipIf(!process.env.RUN_INTEGRATION)("work needing attention", () => {
	let scratch: ScratchSchema;
	let executor: Kysely<DB>;
	let utcWs: number;
	let jakartaWs: number;
	let nextKey = 1;

	async function one(text: string, values: unknown[]): Promise<number> {
		return (await scratch.client.query(text, values)).rows[0].id;
	}

	const addWorkspace = (name: string, owner: number) =>
		one(
			"INSERT INTO workspaces(name,owner_user_id) VALUES ($1,$2) RETURNING id",
			[name, owner],
		);
	const addStatus = (
		ws: number,
		name: string,
		slot: string,
		position: number,
	) =>
		one(
			`INSERT INTO tracker_vocabularies(workspace_id,kind,name,position,colour,slot)
       VALUES ($1,'status',$2,$3,'#888',$4) RETURNING id`,
			[ws, name, position, slot],
		);
	const addColumn = (ws: number, board: number | null) =>
		one(
			`INSERT INTO columns(workspace_id,title,position,board_id)
       VALUES ($1,'Doing',0.5,$2) RETURNING id`,
			[ws, board],
		);

	beforeAll(async () => {
		scratch = await createScratchSchema("attention");
		await applySchema(scratch.client);
		executor = new Kysely<DB>({
			dialect: new PostgresDialect({
				pool: new pg.Pool({
					connectionString: config.DATABASE_URL,
					options: `-csearch_path=${scratch.schema}`,
				}),
			}),
		});
		const user = await one(
			"INSERT INTO users(username,display_name,password_hash) VALUES ($1,'Alice','x') RETURNING id",
			[randomUUID()],
		);
		// No workspace_settings row for Team, so its timezone falls back to UTC.
		utcWs = await addWorkspace("Team", user);
		jakartaWs = await addWorkspace("Jakarta", user);
		await scratch.client.query(
			"INSERT INTO workspace_settings(workspace_id,timezone) VALUES ($1,'Asia/Jakarta')",
			[jakartaWs],
		);
		const doing = await addStatus(utcWs, "Doing it", "in_progress", 0.1);
		const done = await addStatus(utcWs, "Finished", "done", 0.2);
		const canceled = await addStatus(utcWs, "Dropped", "canceled", 0.3);
		const jakartaDoing = await addStatus(
			jakartaWs,
			"Doing it",
			"in_progress",
			0.1,
		);
		const column = await addColumn(utcWs, null);
		const jakartaColumn = await addColumn(jakartaWs, null);
		const agentBoard = await one(
			`INSERT INTO agent_boards(workspace_id,user_id,original_intent)
       VALUES ($1,$2,'Research') RETURNING id`,
			[utcWs, user],
		);
		const agentColumn = await addColumn(utcWs, agentBoard);
		const project = await one(
			`INSERT INTO tracker_projects(workspace_id,name,position,deleted_at)
       VALUES ($1,'Archived',0.5,now()) RETURNING id`,
			[utcWs],
		);

		const add = (title: string, o: CardOptions) =>
			scratch.client.query(
				`INSERT INTO cards(workspace_id,column_id,status_id,project_id,key_number,title,position,
                            due_date,end_date,done_at,deleted_at,started_at)
         VALUES ($1,$2,$3,$4,$5,$6,random(),$7,$8,$9,CASE WHEN $10 THEN now() END,$11)`,
				[
					o.workspace ?? utcWs,
					o.column === undefined ? column : o.column,
					o.status ?? doing,
					o.project ?? null,
					o.unkeyed ? null : nextKey++,
					title,
					o.due ?? null,
					o.end ?? null,
					o.done ?? null,
					o.deleted ?? false,
					o.started ?? null,
				],
			);

		// Overdue and aging at once.
		await add("Board late", { due: "2026-12-09", started: pastLimit(5000) });
		await add("Tracker late", { column: null, end: "2026-12-08" });
		await add("Tied late", { due: "2026-12-09" });
		await add("Late in deleted project", {
			column: null,
			end: "2026-12-07",
			project,
		});
		// Not overdue.
		await add("Due today", { due: "2026-12-10" });
		await add("Due later", { due: "2026-12-11" });
		await add("No date", {});
		await add("Board end date only", { end: "2026-12-01" });
		await add("Tracker due date only", { column: null, due: "2026-12-01" });
		await add("Done", { due: "2026-12-01", status: done, done: "2026-12-02" });
		await add("Done status, no done_at", { due: "2026-12-01", status: done });
		await add("Canceled", { due: "2026-12-01", status: canceled });
		await add("Deleted", { due: "2026-12-01", deleted: true });
		await add("Unkeyed", { due: "2026-12-01", unkeyed: true });
		await add("Agent board", { due: "2026-12-01", column: agentColumn });
		// Aging, with two cards started at the same instant.
		await add("Just over 7 days", { started: pastLimit(1) });
		await add("Tied aging", { started: pastLimit(5000) });
		// Not aging. "No date" above has no started_at.
		const old = pastLimit(1_000_000);
		await add("Exactly 7 days", { started: pastLimit(0) });
		await add("Aged but done", { started: old, done: "2026-12-10" });
		await add("Aged, done status, no done_at", { started: old, status: done });
		await add("Aged but canceled", { started: old, status: canceled });
		await add("Aged but deleted", { started: old, deleted: true });
		await add("Aged agent board", { started: old, column: agentColumn });
		await add("Aged Tracker item", { started: old, column: null });
		await add("Aged elsewhere", {
			started: old,
			workspace: jakartaWs,
			column: jakartaColumn,
			status: jakartaDoing,
		});
		// The same due date as "Due today", in a workspace already on 11 Dec.
		await add("Jakarta late", {
			workspace: jakartaWs,
			column: null,
			status: jakartaDoing,
			end: "2026-12-10",
		});
	});

	afterAll(async () => {
		await executor?.destroy();
		await scratch?.drop();
		await pool.end();
	});

	it("lists only unfinished items due before today, oldest first", async () => {
		const items = await listOverdueItems(executor, utcWs, NOW);
		expect(items.map((i) => i.title)).toEqual([
			"Board end date only",
			"Tracker due date only",
			"Late in deleted project",
			"Tracker late",
			"Board late",
			"Tied late",
		]);
		expect(items[2]).toMatchObject({
			columnId: null,
			projectId: null,
			projectName: null,
			dueDate: "2026-12-07",
		});
		expect(items[4]).toMatchObject({
			columnId: expect.any(Number),
			dueDate: "2026-12-09",
		});
	});

	it("lists only unfinished board cards started over 7 days ago, oldest first", async () => {
		const items = await listAgingItems(executor, utcWs, NOW);
		expect(items.map((i) => i.title)).toEqual([
			"Board late",
			"Tied aging",
			"Just over 7 days",
		]);
		expect(items.every((i) => i.columnId != null)).toBe(true);
		const elsewhere = await listAgingItems(executor, jakartaWs, NOW);
		expect(elsewhere.map((i) => i.title)).toEqual(["Aged elsewhere"]);
	});

	it("uses each workspace's own calendar day at the same instant", async () => {
		const jakarta = await listOverdueItems(executor, jakartaWs, NOW);
		expect(jakarta.map((i) => i.title)).toEqual(["Jakarta late"]);
		const utc = await listOverdueItems(executor, utcWs, NOW);
		expect(utc.map((i) => i.title)).not.toContain("Due today");

		// Half an hour later UTC reaches 11 Dec too.
		const later = await listOverdueItems(
			executor,
			utcWs,
			new Date("2026-12-11T00:00:00Z"),
		);
		expect(later.map((i) => i.title)).toContain("Due today");
	});
});
