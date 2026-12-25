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
import {
	type AssignmentTarget,
	getAssignmentMarks,
} from "./assignment-preview.js";

/** Wednesday 9 December 2026. */
const NOW = new Date("2026-12-09T12:00:00Z");

interface Item {
	status?: number;
	parent?: number;
	source?: "assignees" | "subtasks";
	sprint?: number;
	due?: string;
	assignee?: number;
	/** Bob's retained or current estimate. */
	bob?: number;
}

describe.skipIf(!process.env.RUN_INTEGRATION)("assignment preview", () => {
	let scratch: ScratchSchema;
	let executor: Kysely<DB>;
	let ws: number;
	let otherWs: number;
	let alice: number;
	let bob: number;
	let carol: number;
	let done: number;
	let canceled: number;
	let add: (o?: Item) => Promise<number>;
	let sprint: number;
	let nextKey = 1;

	async function one(text: string, values: unknown[]): Promise<number> {
		return (await scratch.client.query(text, values)).rows[0].id;
	}

	beforeAll(async () => {
		scratch = await createScratchSchema("preview");
		await applySchema(scratch.client);
		executor = new Kysely<DB>({
			dialect: new PostgresDialect({
				pool: new pg.Pool({
					connectionString: config.DATABASE_URL,
					options: `-csearch_path=${scratch.schema}`,
				}),
			}),
		});
		const user = () =>
			one(
				"INSERT INTO users(username,display_name,password_hash) VALUES ($1,'U','x') RETURNING id",
				[randomUUID()],
			);
		alice = await user();
		bob = await user();
		carol = await user();
		const workspace = () =>
			one(
				"INSERT INTO workspaces(name,owner_user_id) VALUES ('Team',$1) RETURNING id",
				[alice],
			);
		ws = await workspace();
		otherWs = await workspace();
		await scratch.client.query(
			"INSERT INTO workspace_members(workspace_id,user_id,role) VALUES ($1,$2,'owner'),($1,$3,'member'),($1,$4,'member')",
			[ws, alice, bob, carol],
		);
		// Alice is not configured, Bob has 8 h a week, Carol is away in the
		// week of 14 December.
		await scratch.client.query(
			"INSERT INTO member_capacity(workspace_id,user_id,weekly_minutes) VALUES ($1,$2,480),($1,$3,480)",
			[ws, bob, carol],
		);
		await scratch.client.query(
			"INSERT INTO member_availability(workspace_id,user_id,start_date,end_date,daily_minutes) VALUES ($1,$2,'2026-12-14','2026-12-18',0),($1,$3,'2026-12-01','2026-12-02',0)",
			[ws, carol, bob],
		);
		const status = (category: string) =>
			one(
				`INSERT INTO tracker_vocabularies(workspace_id,kind,name,position,colour,category)
         VALUES ($1,'status',$2,random(),'#888',$2) RETURNING id`,
				[ws, category],
			);
		const open = await status("started");
		done = await status("completed");
		canceled = await status("canceled");
		const project = await one(
			`INSERT INTO tracker_projects(workspace_id,name,position,time_estimates_enabled,sprints_enabled)
       VALUES ($1,'App',0.5,true,true) RETURNING id`,
			[ws],
		);
		sprint = await one(
			`INSERT INTO tracker_sprints(project_id,number,name,start_date,end_date)
       VALUES ($1,1,'S1','2026-12-14','2026-12-18') RETURNING id`,
			[project],
		);
		add = async (o = {}) => {
			const id = await one(
				`INSERT INTO cards(workspace_id,status_id,project_id,parent_id,item_type,time_source,
                           sprint_id,sprint_position,key_number,title,position,end_date)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'Item',random(),$10) RETURNING id`,
				[
					ws,
					o.status ?? open,
					o.parent ? null : project,
					o.parent ?? null,
					o.parent ? "subtask" : "task",
					o.source ?? "assignees",
					o.sprint ?? null,
					o.sprint ? 1 : null,
					nextKey++,
					o.due ?? null,
				],
			);
			if (o.assignee) {
				await scratch.client.query(
					"INSERT INTO card_assignees(card_id,user_id) VALUES ($1,$2)",
					[id, o.assignee],
				);
			}
			if (o.bob !== undefined) {
				await scratch.client.query(
					"INSERT INTO card_time_estimates(card_id,user_id,minutes) VALUES ($1,$2,$3)",
					[id, bob, o.bob],
				);
			}
			return id;
		};
		// Bob already plans 7 h this week.
		const existing = await add({ due: "2026-12-10", assignee: bob });
		await scratch.client.query(
			"INSERT INTO card_time_estimates(card_id,user_id,minutes) VALUES ($1,$2,420)",
			[existing, bob],
		);
	});

	afterAll(async () => {
		await executor?.destroy();
		await scratch?.drop();
		await pool.end();
	});

	const marks = async (target: AssignmentTarget, workspaceId = ws) => {
		const result = await getAssignmentMarks(executor, workspaceId, target, NOW);
		return result && Object.fromEntries(result.map((m) => [m.userId, m.mark]));
	};
	const of = async (o: Item) => marks({ cardId: await add(o) });

	it("adds a retained part to what is already planned", async () => {
		expect(await of({ due: "2026-12-11", bob: 61 })).toEqual({
			[bob]: "over_capacity",
		});
		// Exactly full is not over.
		expect(await of({ due: "2026-12-11", bob: 60 })).toEqual({});
	});

	it("counts an assigned part once", async () => {
		expect(await of({ due: "2026-12-11", assignee: bob, bob: 60 })).toEqual({});
	});

	it("adds nothing for a part that does not count", async () => {
		expect(await of({ due: "2026-12-11", bob: 600, status: done })).toEqual({});
		expect(
			await of({ due: "2026-12-11", bob: 600, source: "subtasks" }),
		).toEqual({});
		const own = await add();
		expect(await of({ parent: own, due: "2026-12-11", bob: 600 })).toEqual({});
		const closed = await add({ source: "subtasks", status: canceled });
		expect(await of({ parent: closed, due: "2026-12-11", bob: 600 })).toEqual(
			{},
		);
		const summed = await add({ source: "subtasks" });
		expect(await of({ parent: summed, due: "2026-12-11", bob: 600 })).toEqual({
			[bob]: "over_capacity",
		});
	});

	it("looks at the item's window, and this week when it is past or none", async () => {
		expect(await of({ due: "2026-12-16" })).toEqual({
			[carol]: "unavailable",
		});
		expect(await of({ sprint })).toEqual({ [carol]: "unavailable" });
		// Bob's leave of 1-2 December is inside no period that starts today.
		expect(await of({ due: "2026-11-20", bob: 61 })).toEqual({
			[bob]: "over_capacity",
		});
		expect(await of({ bob: 61 })).toEqual({ [bob]: "over_capacity" });
		expect(await marks({})).toEqual({});
		expect(await marks({ dueDate: "2026-12-16" })).toEqual({
			[carol]: "unavailable",
		});
		// A window that began last week still sees the leave before this week.
		expect(
			await marks({ startDate: "2026-12-01", dueDate: "2026-12-09" }),
		).toEqual({});
	});

	it("previews an undated new item over its sprint", async () => {
		expect(await marks({ sprintId: sprint })).toEqual({
			[carol]: "unavailable",
		});
		expect(await marks({ sprintId: sprint }, otherWs)).toEqual({});
		await scratch.client.query(
			"UPDATE tracker_sprints SET deleted_at = now() WHERE id = $1",
			[sprint],
		);
		expect(await marks({ sprintId: sprint })).toEqual({});
		await scratch.client.query(
			"UPDATE tracker_sprints SET deleted_at = NULL WHERE id = $1",
			[sprint],
		);
	});

	it("is not there for another workspace or a missing card", async () => {
		const card = await add();
		expect(await marks({ cardId: card }, otherWs)).toBeNull();
		expect(await marks({ cardId: 999_999 })).toBeNull();
	});
});
