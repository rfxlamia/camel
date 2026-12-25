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
import type { EffortPart } from "./effort.js";
import { loadEffortParts } from "./effort-query.js";

interface Item {
	column?: number | null;
	status?: number;
	project?: number | null;
	parent?: number;
	source?: "assignees" | "subtasks";
	sprint?: number;
	start?: string;
	due?: string;
	end?: string;
	deleted?: boolean;
	assignees?: number[];
	estimate?: Record<number, number>;
}

describe.skipIf(!process.env.RUN_INTEGRATION)("planned effort", () => {
	let scratch: ScratchSchema;
	let executor: Kysely<DB>;
	let ws: number;
	let alice: number;
	let bob: number;
	let gone: number;
	const ids: Record<string, number> = {};
	let parts: EffortPart[];
	let nextKey = 1;

	async function one(text: string, values: unknown[]): Promise<number> {
		return (await scratch.client.query(text, values)).rows[0].id;
	}

	beforeAll(async () => {
		scratch = await createScratchSchema("effort");
		await applySchema(scratch.client);
		executor = new Kysely<DB>({
			dialect: new PostgresDialect({
				pool: new pg.Pool({
					connectionString: config.DATABASE_URL,
					options: `-csearch_path=${scratch.schema}`,
				}),
			}),
		});
		const user = (name: string) =>
			one(
				"INSERT INTO users(username,display_name,password_hash) VALUES ($1,$2,'x') RETURNING id",
				[randomUUID(), name],
			);
		alice = await user("Alice");
		bob = await user("Bob");
		gone = await user("Gone");
		ws = await one(
			"INSERT INTO workspaces(name,owner_user_id) VALUES ('Team',$1) RETURNING id",
			[alice],
		);
		await scratch.client.query(
			"INSERT INTO workspace_members(workspace_id,user_id,role) VALUES ($1,$2,'owner'),($1,$3,'member')",
			[ws, alice, bob],
		);
		const status = (name: string, category: string | null) =>
			one(
				`INSERT INTO tracker_vocabularies(workspace_id,kind,name,position,colour,category)
         VALUES ($1,'status',$2,random(),'#888',$3) RETURNING id`,
				[ws, name, category],
			);
		const open = await status("Doing", "started");
		const done = await status("Done", "completed");
		const canceled = await status("Canceled", "canceled");
		const column = await one(
			"INSERT INTO columns(workspace_id,title,position) VALUES ($1,'Todo',0.5) RETURNING id",
			[ws],
		);
		const project = (name: string, estimates: boolean, sprints: boolean) =>
			one(
				`INSERT INTO tracker_projects(workspace_id,name,position,time_estimates_enabled,sprints_enabled)
         VALUES ($1,$2,random(),$3,$4) RETURNING id`,
				[ws, name, estimates, sprints],
			);
		const app = await project("App", true, true);
		const web = await project("Web", true, false);
		const plain = await project("No estimates", false, false);
		const sprint = (projectId: number) =>
			one(
				`INSERT INTO tracker_sprints(project_id,number,name,start_date,end_date)
         VALUES ($1,1,'S1','2026-12-07','2026-12-18') RETURNING id`,
				[projectId],
			);
		const appSprint = await sprint(app);
		const webSprint = await sprint(web);

		const add = async (title: string, o: Item = {}) => {
			const id = await one(
				`INSERT INTO cards(workspace_id,column_id,status_id,project_id,parent_id,item_type,time_source,
                           sprint_id,sprint_position,key_number,title,position,start_date,due_date,end_date,deleted_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,random(),$12,$13,$14,CASE WHEN $15 THEN now() END)
         RETURNING id`,
				[
					ws,
					o.column ?? null,
					o.status ?? open,
					o.parent ? null : o.project === undefined ? app : o.project,
					o.parent ?? null,
					o.parent ? "subtask" : "task",
					o.source ?? "assignees",
					o.sprint ?? null,
					o.sprint ? 1 : null,
					nextKey++,
					title,
					o.start ?? null,
					o.due ?? null,
					o.end ?? null,
					o.deleted ?? false,
				],
			);
			for (const userId of o.assignees ?? [alice]) {
				await scratch.client.query(
					"INSERT INTO card_assignees(card_id,user_id) VALUES ($1,$2)",
					[id, userId],
				);
			}
			for (const [userId, minutes] of Object.entries(o.estimate ?? {})) {
				await scratch.client.query(
					"INSERT INTO card_time_estimates(card_id,user_id,minutes) VALUES ($1,$2,$3)",
					[id, userId, minutes],
				);
			}
			ids[title] = id;
			return id;
		};

		// Two projects, both date columns, and the sprint window.
		await add("board", {
			column,
			due: "2026-12-09",
			end: "2026-12-30",
			assignees: [alice, bob, gone],
			estimate: { [alice]: 60, [gone]: 999 },
		});
		await add("tracker", {
			project: web,
			start: "2026-12-07",
			due: "2026-12-30",
			end: "2026-12-10",
			estimate: { [alice]: 120 },
		});
		await add("sprinted", { sprint: appSprint, estimate: { [alice]: 0 } });
		await add("hidden sprint", { project: web, sprint: webSprint });
		await add("estimates off", { project: plain, estimate: { [alice]: 30 } });
		await add("unprojected", { project: null, estimate: { [alice]: 30 } });
		// No future capacity.
		await add("done", { status: done, estimate: { [alice]: 600 } });
		await add("canceled", { status: canceled, estimate: { [alice]: 600 } });
		await add("deleted", { deleted: true, estimate: { [alice]: 600 } });
		const closed = await add("canceled parent", {
			status: canceled,
			source: "subtasks",
		});
		await add("under canceled", { parent: closed, estimate: { [alice]: 9 } });
		// A Task that adds up its Subtasks.
		const sum = await add("sum", {
			source: "subtasks",
			sprint: appSprint,
			estimate: { [alice]: 500 },
		});
		await add("sub open", {
			parent: sum,
			end: "2026-12-11",
			assignees: [bob],
			estimate: { [bob]: 45 },
		});
		await add("sub undated", { parent: sum, estimate: { [alice]: 15 } });
		await add("sub done", { parent: sum, status: done });
		await add("sub canceled", { parent: sum, status: canceled });
		const none = await add("no subtasks left", {
			source: "subtasks",
			estimate: { [alice]: 70 },
		});
		await add("only canceled", { parent: none, status: canceled });
		const finished = await add("all subtasks done", { source: "subtasks" });
		await add("finished sub", { parent: finished, status: done });
		// A Subtask of an assignee-sourced Task is not counted.
		await add("uncounted sub", {
			parent: ids.board,
			estimate: { [alice]: 1000 },
		});

		parts = await loadEffortParts(executor, ws);
	});

	afterAll(async () => {
		await executor?.destroy();
		await scratch?.drop();
		await pool.end();
	});

	const of = (title: string) => parts.filter((p) => p.itemId === ids[title]);
	const minutes = (title: string) =>
		Object.fromEntries(of(title).map((p) => [p.userId, p.minutes]));

	it("lists exactly the open work of current members", () => {
		const titles = Object.entries(ids)
			.filter(([, id]) => parts.some((p) => p.itemId === id))
			.map(([title]) => title)
			.sort();
		expect(titles).toEqual([
			"board",
			"estimates off",
			"hidden sprint",
			"no subtasks left",
			"sprinted",
			"sub open",
			"sub undated",
			"tracker",
			"unprojected",
		]);
		expect(parts.some((p) => p.userId === gone)).toBe(false);
	});

	it("gives each assignee their own part, unknown apart from 0", () => {
		expect(minutes("board")).toEqual({ [alice]: 60, [bob]: null });
		expect(minutes("sprinted")).toEqual({ [alice]: 0 });
		expect(minutes("estimates off")).toEqual({ [alice]: null });
		expect(minutes("unprojected")).toEqual({ [alice]: null });
	});

	it("counts Subtask parts for their own assignees, not the Task's", () => {
		expect(of("sum")).toEqual([]);
		expect(minutes("sub open")).toEqual({ [bob]: 45 });
		expect(minutes("sub undated")).toEqual({ [alice]: 15 });
		expect(of("sub open")[0]).toMatchObject({
			taskId: ids.sum,
			dueDate: "2026-12-11",
			sprintEndDate: "2026-12-18",
		});
		expect(minutes("no subtasks left")).toEqual({ [alice]: null });
	});

	it("takes due_date on the Board, end_date in the Tracker", () => {
		expect(of("board")[0].dueDate).toBe("2026-12-09");
		expect(of("tracker")[0]).toMatchObject({
			startDate: "2026-12-07",
			dueDate: "2026-12-10",
		});
	});

	it("has a sprint window only while sprint planning is on", () => {
		expect(of("sprinted")[0]).toMatchObject({
			sprintStartDate: "2026-12-07",
			sprintEndDate: "2026-12-18",
		});
		expect(of("hidden sprint")[0]).toMatchObject({
			sprintId: null,
			sprintStartDate: null,
		});
	});
});
