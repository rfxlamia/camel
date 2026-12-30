import { randomUUID } from "node:crypto";
import { Kysely, PostgresDialect } from "kysely";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { config } from "../../config.js";
import { derivePrefix } from "../../core/tracker-key.js";
import { applySchema } from "../../db/migrate.js";
import { pool } from "../../db/pool.js";
import {
	createScratchSchema,
	type ScratchSchema,
} from "../../db/scratch-schema-test-support.js";
import type { DB } from "../../db/types.js";
import { listMemberOpenItems } from "./workload-items.js";
import { getWorkspaceWorkload } from "./workload-query.js";

describe.skipIf(!process.env.RUN_INTEGRATION)("workspace workload", () => {
	let scratch: ScratchSchema;
	let executor: Kysely<DB>;
	let ws: number;
	let otherWs: number;
	let alice: number;
	let bob: number;
	let carol: number;
	let dave: number;
	let projectId: number;

	beforeAll(async () => {
		scratch = await createScratchSchema("workload");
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
			`INSERT INTO users(username,display_name,password_hash)
       VALUES ($1,'Alice','x'),($2,'Bob','x'),($3,'Carol','x'),($4,'Dave','x')
       RETURNING id`,
			[randomUUID(), randomUUID(), randomUUID(), randomUUID()],
		);
		[alice, bob, carol, dave] = users.rows.map((r) => r.id);
		const workspaces = await q.query(
			`INSERT INTO workspaces(name,owner_user_id) VALUES ('Team',$1),('Other',$1) RETURNING id`,
			[alice],
		);
		[ws, otherWs] = workspaces.rows.map((r) => r.id);
		// Dave was assigned work, then left the workspace: he must not be listed.
		await q.query(
			`INSERT INTO workspace_members(workspace_id,user_id,role)
       VALUES ($1,$2,'owner'),($1,$3,'member'),($1,$4,'member'),($5,$2,'owner')`,
			[ws, alice, bob, carol, otherWs],
		);
		const statuses = await q.query(
			`INSERT INTO tracker_vocabularies(workspace_id,kind,name,position,colour,slot,category)
       VALUES ($1,'status','Todo',0.1,'#888','todo',NULL),
              ($1,'status','Doing',0.2,'#888','in_progress','started'),
              ($1,'status','Done',0.3,'#888','done','completed'),
              ($1,'status','Canceled',0.4,'#888','canceled','canceled'),
              ($2,'status','Todo',0.1,'#888','todo',NULL)
       RETURNING id`,
			[ws, otherWs],
		);
		const [todo, doing, done, canceled, otherTodo] = statuses.rows.map(
			(r) => r.id,
		);
		const col = await q.query(
			`INSERT INTO columns(workspace_id,title,position) VALUES ($1,'Todo',0.5) RETURNING id`,
			[ws],
		);
		const column = col.rows[0].id;
		const projects = await q.query(
			`INSERT INTO tracker_projects(workspace_id,name,position) VALUES ($1,'Mobile app',0.5) RETURNING id`,
			[ws],
		);
		projectId = projects.rows[0].id;

		const insertCard = async (
			title: string,
			opts: {
				column?: number | null;
				status: number;
				project?: number | null;
				deleted?: boolean;
				workspace?: number;
				key?: number | null;
			},
		): Promise<number> => {
			const res = await q.query(
				`INSERT INTO cards(workspace_id,column_id,status_id,project_id,key_number,title,position,deleted_at)
         VALUES ($1,$2,$3,$4,$5,$6,random(),CASE WHEN $7 THEN now() END)
         RETURNING id`,
				[
					opts.workspace ?? ws,
					opts.column ?? null,
					opts.status,
					opts.project ?? null,
					opts.key === undefined ? Math.floor(Math.random() * 1e6) : opts.key,
					title,
					opts.deleted ?? false,
				],
			);
			return res.rows[0].id;
		};
		const assign = (cardId: number, ...userIds: number[]) =>
			q.query(
				`INSERT INTO card_assignees(card_id,user_id) SELECT $1, unnest($2::int[])`,
				[cardId, userIds],
			);

		// Alice: board card (todo) + 2 project items (1 doing) + shared item.
		await assign(
			await insertCard("Board todo", { column, status: todo }),
			alice,
		);
		await assign(
			await insertCard("Project todo", { status: todo, project: projectId }),
			alice,
		);
		await assign(
			await insertCard("Project doing", { status: doing, project: projectId }),
			alice,
		);
		// Shared item counts once for each assignee.
		await assign(
			await insertCard("Shared doing", { column, status: doing }),
			alice,
			bob,
		);
		// Excluded for everyone: done, canceled, deleted, unkeyed, other workspace.
		await assign(await insertCard("Done", { status: done }), alice, bob);
		await assign(await insertCard("Canceled", { status: canceled }), alice);
		await assign(
			await insertCard("Deleted", { status: todo, deleted: true }),
			alice,
		);
		await assign(await insertCard("Unkeyed", { status: todo, key: null }), bob);
		await assign(
			await insertCard("Other ws", { status: otherTodo, workspace: otherWs }),
			alice,
		);
		// Assigned to someone who is no longer a member: counts as unassigned.
		await assign(await insertCard("Former member", { status: todo }), dave);
		// A current member plus an ex-member: assigned, not unassigned.
		await assign(await insertCard("Bob and Dave", { status: todo }), bob, dave);
		// Unassigned: one open (counted), one done and one deleted (not counted).
		await insertCard("Nobody", { status: todo });
		await insertCard("Nobody done", { status: done });
		await insertCard("Nobody deleted", { status: todo, deleted: true });
	});

	afterAll(async () => {
		await executor?.destroy();
		await scratch?.drop();
		await pool.end();
	});

	it("counts open and in-progress items per member, bucketed by project", async () => {
		const { members, unassigned } = await getWorkspaceWorkload(executor, ws);
		expect(unassigned).toBe(2);

		expect(members.map((m) => m.userId)).toEqual([alice, bob, carol]);
		expect(members.some((m) => m.userId === dave)).toBe(false);

		const [a, b, c] = members;
		expect(a).toMatchObject({ displayName: "Alice", open: 4, inProgress: 2 });
		expect(a.projects).toEqual([
			{ projectId, name: "Mobile app", open: 2, inProgress: 1 },
			{ projectId: null, name: null, open: 2, inProgress: 1 },
		]);
		expect(b).toMatchObject({ displayName: "Bob", open: 2, inProgress: 1 });
		expect(b.projects).toEqual([
			{ projectId: null, name: null, open: 2, inProgress: 1 },
		]);
		expect(c).toEqual({
			userId: carol,
			displayName: "Carol",
			open: 0,
			inProgress: 0,
			projects: [],
		});

		for (const member of members) {
			const sum = member.projects.reduce((n, p) => n + p.open, 0);
			expect(member.open).toBe(sum);
		}
	});

	it("lists one member's open items in a stable order", async () => {
		const q = scratch.client;
		// Distinct, tied and missing dates across both board and tracker rows.
		await q.query(
			`UPDATE cards SET due_date = '2026-12-15' WHERE workspace_id = $1 AND title = 'Board todo'`,
			[ws],
		);
		await q.query(
			`UPDATE cards SET end_date = '2026-12-15' WHERE workspace_id = $1 AND title = 'Project todo'`,
			[ws],
		);
		await q.query(
			`UPDATE cards SET end_date = '2026-12-20' WHERE workspace_id = $1 AND title = 'Project doing'`,
			[ws],
		);
		const keys = await q.query(
			`SELECT title, key_number FROM cards WHERE workspace_id = $1`,
			[ws],
		);
		const keyOf = (title: string) =>
			`${derivePrefix("Team")}-${keys.rows.find((r) => r.title === title).key_number}`;
		const tied = ["Board todo", "Project todo"].sort(
			(a, b) =>
				keys.rows.find((r) => r.title === a).key_number -
				keys.rows.find((r) => r.title === b).key_number,
		);

		const items = await listMemberOpenItems(executor, ws, alice);

		expect(items.map((i) => i.title)).toEqual([
			"Project doing",
			"Shared doing",
			...tied,
		]);
		const byTitle = Object.fromEntries(items.map((i) => [i.title, i]));
		expect(byTitle["Project doing"]).toEqual({
			id: expect.any(Number),
			key: keyOf("Project doing"),
			columnId: null,
			title: "Project doing",
			projectId,
			projectName: "Mobile app",
			status: { name: "Doing", inProgress: true },
			priority: null,
			dueDate: "2026-12-20",
		});
		expect(byTitle["Board todo"]).toMatchObject({
			columnId: expect.any(Number),
			projectId: null,
			projectName: null,
			status: { name: "Todo", inProgress: false },
			dueDate: "2026-12-15",
		});
		expect(byTitle["Shared doing"].dueDate).toBeNull();

		expect(await listMemberOpenItems(executor, ws, carol)).toEqual([]);
		expect((await getWorkspaceWorkload(executor, otherWs)).unassigned).toBe(0);
	});
});
