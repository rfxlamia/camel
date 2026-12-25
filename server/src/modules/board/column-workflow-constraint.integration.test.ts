// #472: a live, placed card's column belongs to its effective workflow: its
// project's own columns, else the workspace's. The database enforces it.
import "dotenv/config";
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import {
	deleteProjects,
	insertProject,
	insertProjectColumns,
} from "../../lib/project-workflow.test-support.js";
import {
	app,
	insertColumns,
	installDatabaseHooks,
	pool,
	request,
	statusId,
	WORKSPACE_ID,
} from "./columns-is-done-remap.test-support.js";

installDatabaseHooks();

type NewCard = {
	column: number | null;
	project?: number;
	parent?: number;
	deleted?: boolean;
};

async function card({ column, project, parent, deleted }: NewCard) {
	const { rows } = await pool.query<{ id: number }>(
		`INSERT INTO cards (workspace_id, column_id, project_id, parent_id,
		   item_type, title, position, status_id, deleted_at)
		 VALUES ($1, $2, $3, $4, $5, 'Card', 100, $6, $7) RETURNING id`,
		[
			WORKSPACE_ID,
			column,
			project ?? null,
			parent ?? null,
			parent ? "subtask" : "task",
			await statusId("backlog"),
			deleted ? new Date() : null,
		],
	);
	return rows[0].id;
}

const set = (id: number, assignments: string, values: unknown[] = []) =>
	pool.query(`UPDATE cards SET ${assignments} WHERE id = $1`, [id, ...values]);

const refused = (write: Promise<unknown>) =>
	expect(write).rejects.toMatchObject({ constraint: "cards_column_workflow" });

/** A workspace with one inheriting and one customized project. */
async function fixture() {
	const [shared, sharedDone] = await insertColumns([
		{ title: "Backlog", position: 1000, isDone: false },
		{ title: "Done", position: 2000, isDone: true },
	]);
	const release = await insertProject(WORKSPACE_ID, "Release");
	const support = await insertProject(WORKSPACE_ID, "Support");
	const [own, ownNext] = await insertProjectColumns(WORKSPACE_ID, support, [
		{ title: "Inbox", role: "backlog" },
		{ title: "Working" },
	]);
	return { shared, sharedDone, release, support, own, ownNext };
}

describe.skipIf(!process.env.RUN_INTEGRATION)("column workflow rule", () => {
	// The hooks above have removed the cards and columns by now.
	beforeEach(() => deleteProjects(WORKSPACE_ID));

	it("refuses an insert or a column change outside the workflow", async () => {
		const f = await fixture();
		await refused(card({ column: f.shared, project: f.support }));
		await refused(card({ column: f.own, project: f.release }));
		await refused(card({ column: f.own }));

		const inherited = await card({ column: f.shared, project: f.release });
		const owned = await card({ column: f.own, project: f.support });
		await set(inherited, "column_id = $2", [f.sharedDone]);
		await set(owned, "column_id = $2", [f.ownNext]);
		await refused(set(owned, "column_id = $2", [f.shared]));
		await refused(set(inherited, "column_id = $2", [f.own]));
	});

	it("refuses a project change that leaves the card outside", async () => {
		const f = await fixture();
		const id = await card({ column: f.shared, project: f.release });
		await refused(set(id, "project_id = $2", [f.support]));
		await set(id, "project_id = $2, column_id = $3", [f.support, f.own]);
		await refused(set(id, "project_id = NULL"));
	});

	it("refuses a retired column", async () => {
		const f = await fixture();
		await pool.query("UPDATE columns SET retired_at = now() WHERE id = $1", [
			f.ownNext,
		]);
		await refused(card({ column: f.ownNext, project: f.support }));
		const id = await card({ column: f.own, project: f.support });
		await refused(set(id, "column_id = $2", [f.ownNext]));
	});

	it("leaves a card that already sits on a retired column there", async () => {
		const f = await fixture();
		const id = await card({ column: f.own, project: f.support });
		await pool.query("UPDATE columns SET retired_at = now() WHERE id = $1", [
			f.own,
		]);
		await set(id, "column_id = column_id, project_id = project_id");
		await refused(set(id, "project_id = $2", [f.release]));
		await set(id, "deleted_at = now()");
		await refused(set(id, "deleted_at = NULL"));
	});

	it("skips soft-deleted cards until they are undeleted", async () => {
		const f = await fixture();
		const id = await card({
			column: f.shared,
			project: f.support,
			deleted: true,
		});
		await refused(set(id, "deleted_at = NULL"));
		await set(id, "deleted_at = NULL, column_id = $2", [f.own]);
	});

	it("holds Subtasks to the workflow of their Task's project", async () => {
		const f = await fixture();
		const task = await card({ column: null, project: f.support });
		await refused(card({ column: f.shared, parent: task }));
		const sub = await card({ column: f.own, parent: task });
		// The Subtask's row is not written, yet it would be left outside.
		await refused(set(task, "project_id = $2", [f.release]));

		const client = await pool.connect();
		try {
			await client.query("BEGIN");
			await client.query("UPDATE cards SET project_id = $2 WHERE id = $1", [
				task,
				f.release,
			]);
			await client.query("UPDATE cards SET column_id = $2 WHERE id = $1", [
				sub,
				f.shared,
			]);
			await client.query("COMMIT");
		} finally {
			client.release();
		}
	});

	it("leaves agent boards alone", async () => {
		const f = await fixture();
		const board = await pool.query<{ id: number }>(
			`INSERT INTO agent_boards (workspace_id, user_id, original_intent)
			 VALUES ($1, 1, 'Agent') RETURNING id`,
			[WORKSPACE_ID],
		);
		const column = await pool.query<{ id: number }>(
			`INSERT INTO columns (workspace_id, board_id, title, position)
			 VALUES ($1, $2, 'Step', 1) RETURNING id`,
			[WORKSPACE_ID, board.rows[0].id],
		);
		await card({ column: column.rows[0].id, project: f.support });
		await expect(
			pool.query("UPDATE columns SET project_id = $2 WHERE id = $1", [
				column.rows[0].id,
				f.support,
			]),
		).rejects.toMatchObject({ constraint: "columns_one_owner" });
		await pool.query("DELETE FROM cards WHERE workspace_id = $1", [
			WORKSPACE_ID,
		]);
		await pool.query("DELETE FROM agent_boards WHERE id = $1", [
			board.rows[0].id,
		]);
	});

	it("refuses an unknown project as a column's owner", async () => {
		await expect(
			insertProjectColumns(WORKSPACE_ID, 2_000_000_000, [{ title: "X" }]),
		).rejects.toMatchObject({ code: "23503" });
	});

	it("lets a workspace with project columns be deleted", async () => {
		const { rows } = await pool.query<{ id: number }>(
			`INSERT INTO workspaces (name, owner_user_id, is_personal)
			 VALUES ('Gone', 1, false) RETURNING id`,
		);
		const support = await insertProject(rows[0].id, "Support");
		await insertProjectColumns(rows[0].id, support, [{ title: "Inbox" }]);
		await pool.query("DELETE FROM workspaces WHERE id = $1", [rows[0].id]);
	});

	it("judges the default role within the column's own workflow", async () => {
		await insertColumns([{ title: "Backlog", position: 1000, isDone: false }]);
		const support = await insertProject(WORKSPACE_ID, "Support");
		const roles: string[] = [];
		for (const title of ["One", "Two", "Three"]) {
			const { rows } = await pool.query(
				`INSERT INTO columns (workspace_id, project_id, title, position)
				 VALUES ($1, $2, $3, 1) RETURNING status_role`,
				[WORKSPACE_ID, support, title],
			);
			roles.push(rows[0].status_role);
		}
		expect(roles).toEqual(["backlog", "todo", "in_progress"]);
	});

	it("answers 409 to a member", async () => {
		const f = await fixture();
		const id = await card({ column: f.shared, project: f.release });
		const res = await request(app)
			.patch(`/api/workspaces/${WORKSPACE_ID}/cards/${id}`)
			.send({ projectId: f.support, confirmMove: "stale" });
		if (res.body.code === "project_move") {
			const confirmed = await request(app)
				.patch(`/api/workspaces/${WORKSPACE_ID}/cards/${id}`)
				.send({ projectId: f.support, confirmMove: res.body.move.token });
			expect(confirmed.status).toBe(409);
			expect(confirmed.body.code).toBe("column_outside_workflow");
			return;
		}
		expect(res.status).toBe(409);
		expect(res.body.code).toBe("column_outside_workflow");
	});

	it("is added by a migration that changes no row when applied again", async () => {
		const f = await fixture();
		await card({ column: f.own, project: f.support });
		const read = async () => ({
			columns: (
				await pool.query(
					"SELECT * FROM columns WHERE workspace_id = $1 ORDER BY id",
					[WORKSPACE_ID],
				)
			).rows,
			cards: (
				await pool.query(
					"SELECT * FROM cards WHERE workspace_id = $1 ORDER BY id",
					[WORKSPACE_ID],
				)
			).rows,
		});
		const migrate = async () => {
			for (const file of ["schema.sql", "agent-schema.sql"]) {
				await pool.query(
					readFileSync(new URL(`../../db/${file}`, import.meta.url), "utf8"),
				);
			}
		};
		// The first run gives the raw row the key that older rows are given.
		await migrate();
		const before = await read();
		await migrate();
		expect(await read()).toEqual(before);
		const made = await pool.query(
			`SELECT to_regclass('idx_columns_project')::text AS index,
			   EXISTS (SELECT 1 FROM pg_constraint
			     WHERE conname = 'columns_one_owner') AS one_owner`,
		);
		expect(made.rows[0]).toEqual({
			index: "idx_columns_project",
			one_owner: true,
		});
	});
});
