// #472 (R1, R3, R8): every choice the server makes, and every column change,
// looks at one workflow only.
import "dotenv/config";
import { beforeEach, describe, expect, it } from "vitest";
import { applyBoardCardStatusChange } from "../../core/board-card-status-change.js";
import { createMyWorkMarkDoneCommand } from "../../core/my-work-mark-done.js";
import { derivePrefix, formatKey } from "../../core/tracker-key.js";
import { db } from "../../db/kysely.js";
import {
	deleteProjects,
	insertProject,
	insertProjectColumns,
} from "../../lib/project-workflow.test-support.js";
import {
	addCard,
	app,
	insertColumns,
	installDatabaseHooks,
	mockTestUser,
	pool,
	request,
	statusId,
	WORKSPACE_ID,
} from "./columns-is-done-remap.test-support.js";

installDatabaseHooks();

const base = `/api/workspaces/${WORKSPACE_ID}`;

/**
 * The workspace columns sit before the project's in position order, so a choice
 * that looked at both would take a workspace column.
 */
async function fixture() {
	const [backlog, todo, doing, done] = await insertColumns([
		{ title: "Backlog", position: 10, isDone: false },
		{ title: "Todo", position: 20, isDone: false },
		{ title: "Doing", position: 30, isDone: false },
		{ title: "Done", position: 40, isDone: true },
	]);
	const release = await insertProject(WORKSPACE_ID, "Release");
	const support = await insertProject(WORKSPACE_ID, "Support");
	const [inbox, working, shipped] = await insertProjectColumns(
		WORKSPACE_ID,
		support,
		[
			{ title: "Inbox", role: "backlog" },
			{ title: "Working" },
			{ title: "Shipped", isDone: true },
		],
	);
	return {
		backlog,
		todo,
		doing,
		done,
		release,
		support,
		inbox,
		working,
		shipped,
	};
}

let nextKey = 1;

async function card(column: number, slot: string, project?: number) {
	const id = await addCard(column, slot);
	const key = nextKey++;
	await pool.query(
		"UPDATE cards SET project_id = $2, key_number = $3 WHERE id = $1",
		[id, project ?? null, key],
	);
	return { id, key };
}

/** Inserted in the project's column at once, as the database demands. */
async function ownCard(column: number, slot: string, project: number) {
	const key = nextKey++;
	const { rows } = await pool.query<{ id: number }>(
		`INSERT INTO cards (workspace_id, column_id, project_id, title, position,
		   status_id, key_number)
		 VALUES ($1, $2, $3, 'Own', 100, $4, $5) RETURNING id`,
		[WORKSPACE_ID, column, project, await statusId(slot), key],
	);
	return { id: rows[0].id, key };
}

const row = async (id: number) =>
	(
		await pool.query(
			`SELECT c.column_id, v.slot FROM cards c
			 JOIN tracker_vocabularies v ON v.id = c.status_id WHERE c.id = $1`,
			[id],
		)
	).rows[0];

const doneFlags = async (ids: number[]) =>
	(
		await pool.query(
			"SELECT is_done FROM columns WHERE id = ANY($1) ORDER BY array_position($1, id)",
			[ids],
		)
	).rows.map((r) => r.is_done);

const keyOf = async (key: number) => {
	const { rows } = await pool.query(
		"SELECT name FROM workspaces WHERE id = $1",
		[WORKSPACE_ID],
	);
	return formatKey(derivePrefix(rows[0].name), key);
};

describe.skipIf(!process.env.RUN_INTEGRATION)("writes in one workflow", () => {
	// The hooks above have removed the cards and columns by now.
	beforeEach(() => deleteProjects(WORKSPACE_ID));

	it("moves a status change inside the card's workflow", async () => {
		const f = await fixture();
		const mine = await ownCard(f.inbox, "backlog", f.support);
		await request(app)
			.patch(`${base}/tracker/items/${await keyOf(mine.key)}`)
			.send({ statusId: await statusId("in_progress") })
			.expect(200);
		expect(await row(mine.id)).toEqual({
			column_id: f.working,
			slot: "in_progress",
		});
		const done = await statusId("done");
		// GitHub sync and reopening go through the same function.
		const result = await db.transaction().execute((trx) =>
			applyBoardCardStatusChange(trx, {
				workspaceId: WORKSPACE_ID,
				actor: mockTestUser,
				cardId: mine.id,
				targetStatusId: done,
				enforceWip: false,
			}),
		);
		expect(result).toMatchObject({ kind: "ok", moved: true });
		expect(await row(mine.id)).toEqual({ column_id: f.shipped, slot: "done" });
	});

	it("marks My Work done in the project's Done column", async () => {
		const f = await fixture();
		const mine = await ownCard(f.working, "in_progress", f.support);
		await pool.query(
			"INSERT INTO card_assignees (card_id, user_id) VALUES ($1, $2)",
			[mine.id, mockTestUser.id],
		);
		const result = await createMyWorkMarkDoneCommand().markDone({
			userId: mockTestUser.id,
			actor: mockTestUser,
			workspaceId: WORKSPACE_ID,
			source: "board",
			keyNumber: mine.key,
		});
		expect(result).toMatchObject({ kind: "ok", moved: true });
		expect(await row(mine.id)).toEqual({ column_id: f.shipped, slot: "done" });
	});

	it("refuses a move out of the workflow", async () => {
		const f = await fixture();
		const mine = await ownCard(f.inbox, "backlog", f.support);
		const res = await request(app)
			.post(`${base}/cards/${mine.id}/move`)
			.send({ toColumnId: f.doing, index: 0 });
		expect(res.status).toBe(409);
		expect(res.body.code).toBe("column_outside_workflow");
		expect(await row(mine.id)).toEqual({
			column_id: f.inbox,
			slot: "backlog",
		});
	});

	it("changes only the cards of the patched column's workflow", async () => {
		const f = await fixture();
		const loose = await card(f.doing, "in_progress");
		const inherited = await card(f.doing, "in_progress", f.release);
		const mine = await ownCard(f.working, "in_progress", f.support);

		await request(app)
			.patch(`${base}/columns/${f.doing}`)
			.send({ statusRole: "todo" })
			.expect(200);
		expect((await row(loose.id)).slot).toBe("todo");
		expect((await row(inherited.id)).slot).toBe("todo");
		expect((await row(mine.id)).slot).toBe("in_progress");

		await request(app)
			.patch(`${base}/columns/${f.working}`)
			.send({ isDone: true })
			.expect(200);
		expect((await row(mine.id)).slot).toBe("done");
		expect((await row(loose.id)).slot).toBe("todo");
		expect(await doneFlags([f.done, f.shipped, f.working])).toEqual([
			true,
			false,
			true,
		]);

		await request(app)
			.patch(`${base}/columns/${f.done}`)
			.send({ isDone: true })
			.expect(200);
		expect(await doneFlags([f.done, f.working])).toEqual([true, true]);
	});

	it("guards the last Backlog of each workflow by itself", async () => {
		const f = await fixture();
		for (const column of [f.inbox, f.backlog]) {
			const patched = await request(app)
				.patch(`${base}/columns/${column}`)
				.send({ statusRole: "todo" });
			expect(patched.status).toBe(409);
			expect(patched.body.code).toBe("required_column");
			const deleted = await request(app).delete(`${base}/columns/${column}`);
			expect(deleted.status).toBe(409);
			expect(deleted.body.code).toBe("required_column");
		}
	});

	it("offers only the workflow's columns as destinations", async () => {
		const f = await fixture();
		await ownCard(f.working, "in_progress", f.support);
		const destinations = async (column: number) =>
			(
				await request(app).get(`${base}/columns/${column}/deletion`)
			).body.destinations.map((d: { id: number }) => d.id);
		expect(await destinations(f.working)).toEqual([f.inbox, f.shipped]);
		expect(await destinations(f.doing)).toEqual([f.backlog, f.todo, f.done]);
	});

	it("counts workspace columns only for a new column and the template", async () => {
		const support = await insertProject(WORKSPACE_ID, "Support");
		await insertProjectColumns(WORKSPACE_ID, support, [
			{ title: "Inbox", role: "backlog" },
			{ title: "Shipped", isDone: true },
		]);
		const first = await request(app)
			.post(`${base}/columns`)
			.send({ title: "First" })
			.expect(201);
		expect(first.body.position).toBe(1024);
		await pool.query("UPDATE columns SET retired_at = now() WHERE id = $1", [
			first.body.id,
		]);
		await request(app)
			.post(`${base}/columns/batch`)
			.send({
				templateName: "kanban",
				columns: [
					{ title: "Backlog", color: null, isDone: false },
					{ title: "Done", color: null, isDone: true },
				],
			})
			.expect(201);
	});
});
