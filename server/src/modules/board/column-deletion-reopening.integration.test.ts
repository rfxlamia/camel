// #472 (R0): a column deletion that opens work under completed Tasks and Epics
// reopens them with one confirmation, and never completes over open Subtasks.
import "dotenv/config";
import { describe, expect, it } from "vitest";
import {
	addCard,
	app,
	insertColumns,
	installDatabaseHooks,
	pool,
	request,
	statusId,
	WORKSPACE_ID,
} from "./columns-is-done-remap.test-support.js";

installDatabaseHooks();

const base = `/api/workspaces/${WORKSPACE_ID}`;
const at = (columnId: number) => `${base}/columns/${columnId}`;

/** Backlog, Doing, two Done columns, and a project with a Done Epic. */
async function fixture() {
	await pool.query(
		"UPDATE tracker_vocabularies SET category = 'completed' WHERE id = $1",
		[await statusId("done")],
	);
	const [backlog, doing, done, shipped] = await insertColumns([
		{ title: "Backlog", position: 1000, isDone: false },
		{
			title: "Doing",
			position: 2000,
			isDone: false,
			statusRole: "in_progress",
		},
		{ title: "Done", position: 3000, isDone: true },
		{ title: "Shipped", position: 4000, isDone: true },
	]);
	const project = await pool.query(
		`INSERT INTO tracker_projects (workspace_id, name, position)
		 VALUES ($1, 'Reopening ' || gen_random_uuid(), 1000) RETURNING id`,
		[WORKSPACE_ID],
	);
	const projectId = project.rows[0].id as number;
	return { backlog, doing, done, shipped, projectId };
}

type Fixture = Awaited<ReturnType<typeof fixture>>;

async function insert(
	f: Fixture,
	type: "epic" | "task" | "subtask",
	{
		column = null as number | null,
		slot = "done",
		epic = null as number | null,
		parent = null as number | null,
		title = type as string,
	} = {},
) {
	const { rows } = await pool.query(
		`INSERT INTO cards (workspace_id, column_id, title, position, status_id,
		                    item_type, epic_id, parent_id, project_id, key_number)
		 VALUES ($1, $2, $3, 100, $4, $5, $6, $7, $8,
		         (SELECT COALESCE(max(key_number), 0) + 1 FROM cards WHERE workspace_id = $1))
		 RETURNING id`,
		[
			WORKSPACE_ID,
			column,
			title,
			await statusId(slot),
			type,
			epic,
			parent,
			// A Subtask reads its project from its Task.
			type === "subtask" ? null : f.projectId,
		],
	);
	return rows[0].id as number;
}

async function read(id: number) {
	const { rows } = await pool.query(
		`SELECT c.column_id, c.version, st.slot FROM cards c
		 JOIN tracker_vocabularies st ON st.id = c.status_id WHERE c.id = $1`,
		[id],
	);
	return rows[0];
}

async function remove(
	columnId: number,
	moveCardIds: number[],
	toColumnId: number,
	reopenAncestors?: { id: number; version: number }[],
) {
	const { body } = await request(app).get(`${at(columnId)}/deletion`);
	return request(app).delete(at(columnId)).send({
		token: body.token,
		moveCardIds,
		toColumnId,
		reopenAncestors,
	});
}

const answer = (body: { ancestors: { id: number; version: number }[] }) =>
	body.ancestors.map(({ id, version }) => ({ id, version }));

/** A Done Subtask in Done, under a Done Task in Shipped, under a Done Epic. */
async function doneTree(f: Fixture) {
	const epic = await insert(f, "epic");
	const task = await insert(f, "task", { column: f.shipped, epic });
	const sub = await insert(f, "subtask", { column: f.done, parent: task });
	return { epic, task, sub };
}

async function events(cardId: number) {
	const { rows } = await pool.query(
		"SELECT count(*)::int AS n FROM card_events WHERE workspace_id = $1 AND card_id = $2",
		[WORKSPACE_ID, cardId],
	);
	return rows[0].n;
}

describe.skipIf(!process.env.RUN_INTEGRATION)(
	"column deletion and completed work",
	() => {
		it("lists every completed ancestor and reopens them all on one confirmation", async () => {
			const f = await fixture();
			const { epic, task, sub } = await doneTree(f);

			const asked = await remove(f.done, [sub], f.doing);

			expect(asked.status).toBe(409);
			expect(asked.body.code).toBe("completed_ancestors");
			expect(asked.body.ancestors).toMatchObject([
				{ id: epic, type: "epic" },
				{ id: task, type: "task" },
			]);
			expect((await read(sub)).column_id).toBe(f.done);
			expect((await read(task)).slot).toBe("done");

			const res = await remove(f.done, [sub], f.doing, answer(asked.body));

			expect(res.status).toBe(204);
			expect(await read(sub)).toMatchObject({
				column_id: f.doing,
				slot: "in_progress",
			});
			expect(await read(task)).toMatchObject({
				column_id: f.doing,
				slot: "in_progress",
			});
			expect((await read(epic)).slot).toBe("in_progress");
			expect(await events(task)).toBe(1);
			const epicEntry = await pool.query(
				`SELECT count(*)::int AS n FROM card_events
				 WHERE workspace_id = $1 AND event_type = 'tracker_epic_updated'`,
				[WORKSPACE_ID],
			);
			expect(epicEntry.rows[0].n).toBe(1);
		});

		it("asks again when a listed ancestor changed or the list does not match", async () => {
			const f = await fixture();
			const { task, sub } = await doneTree(f);
			const asked = await remove(f.done, [sub], f.doing);
			await pool.query("UPDATE cards SET version = version + 1 WHERE id = $1", [
				task,
			]);

			for (const list of [
				answer(asked.body),
				answer(asked.body).slice(0, 1),
				[...answer(asked.body), { id: sub, version: 1 }],
			]) {
				const res = await remove(f.done, [sub], f.doing, list);
				expect(res.status).toBe(409);
				expect(res.body.code).toBe("completed_ancestors");
			}
			expect((await read(sub)).column_id).toBe(f.done);
		});

		it("does not list a Task that moves with its Subtask", async () => {
			const f = await fixture();
			const epic = await insert(f, "epic");
			const task = await insert(f, "task", { column: f.done, epic });
			const sub = await insert(f, "subtask", { column: f.done, parent: task });

			const asked = await remove(f.done, [task, sub], f.doing);

			expect(asked.body.ancestors).toMatchObject([{ id: epic }]);
			const res = await remove(
				f.done,
				[task, sub],
				f.doing,
				answer(asked.body),
			);
			expect(res.status).toBe(204);
			expect((await read(sub)).slot).toBe("in_progress");
		});

		it("changes nothing when an ancestor cannot be reopened", async () => {
			const f = await fixture();
			const { epic, task, sub } = await doneTree(f);
			await pool.query("UPDATE columns SET wip_limit = 1 WHERE id = $1", [
				f.doing,
			]);
			await addCard(f.doing, "in_progress");
			const asked = await remove(f.done, [sub], f.doing);

			const res = await remove(f.done, [sub], f.doing, answer(asked.body));

			expect(res.status).toBe(409);
			expect(res.body.code).toBe("wip_limit_reached");
			expect((await read(epic)).slot).toBe("done");
			expect((await read(task)).column_id).toBe(f.shipped);
			expect((await read(sub)).column_id).toBe(f.done);
		});

		it.each([
			"column",
			"no column",
		])("names the Task whose Subtask with %s stays open", async (where) => {
			const f = await fixture();
			const task = await insert(f, "task", {
				column: f.doing,
				slot: "in_progress",
			});
			await insert(f, "subtask", {
				column: where === "column" ? f.backlog : null,
				slot: "backlog",
				parent: task,
			});

			const res = await remove(f.doing, [task], f.done);

			expect(res.status).toBe(409);
			expect(res.body.code).toBe("open_subtasks");
			expect(res.body.error).toMatch(/-\d+ has open Subtasks/);
			expect((await read(task)).column_id).toBe(f.doing);
		});
	},
);
