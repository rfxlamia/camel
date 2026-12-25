// #472 (R8): a member's status change asks which column when several fit.
import "dotenv/config";
import { beforeEach, describe, expect, it } from "vitest";
import { applyBoardCardStatusChange } from "../../core/board-card-status-change.js";
import { derivePrefix, formatKey } from "../../core/tracker-key.js";
import { db } from "../../db/kysely.js";
import {
	deleteProjects,
	insertProject,
	insertProjectColumns,
} from "../../lib/project-workflow.test-support.js";
import {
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

async function placeCard(columnId: number, project: number | null) {
	const { rows } = await pool.query<{ id: number }>(
		`INSERT INTO cards (workspace_id, column_id, project_id, title, position,
		   status_id, key_number)
		 VALUES ($1, $2, $3, 'Ask', 100, $4, 7) RETURNING id`,
		[WORKSPACE_ID, columnId, project, await statusId("backlog")],
	);
	const workspace = await pool.query(
		"SELECT name FROM workspaces WHERE id = $1",
		[WORKSPACE_ID],
	);
	const key = formatKey(derivePrefix(workspace.rows[0].name), 7);
	return {
		id: rows[0].id,
		send: async (slot: string, more: Record<string, unknown> = {}) =>
			request(app)
				.patch(`${base}/tracker/items/${key}`)
				.send({ statusId: await statusId(slot), ...more }),
		row: async () =>
			(
				await pool.query("SELECT column_id, version FROM cards WHERE id = $1", [
					rows[0].id,
				])
			).rows[0],
	};
}

describe.skipIf(!process.env.RUN_INTEGRATION)("status choice", () => {
	beforeEach(() => deleteProjects(WORKSPACE_ID));

	it.each([
		"workspace",
		"project",
	])("asks which column in the %s workflow and takes the answer", async (owner) => {
		const shared = await insertColumns([
			{ title: "Backlog", position: 10, isDone: false },
			{
				title: "Doing",
				position: 20,
				isDone: false,
				statusRole: "in_progress",
			},
			{
				title: "Review",
				position: 30,
				isDone: false,
				statusRole: "in_progress",
			},
			{ title: "Done", position: 40, isDone: true },
		]);
		let [backlog, doing, waiting] = shared;
		let project: number | null = null;
		if (owner === "project") {
			project = await insertProject(WORKSPACE_ID, "Support");
			[backlog, doing, waiting] = await insertProjectColumns(
				WORKSPACE_ID,
				project,
				[
					{ title: "Inbox", role: "backlog" },
					{ title: "Working" },
					{ title: "Waiting", wipLimit: 1 },
					{ title: "Shipped", isDone: true },
				],
			);
		}
		await pool.query(
			`UPDATE columns SET is_signable = true, signable_assignee_id = $2
				 WHERE id = $1`,
			[waiting, mockTestUser.id],
		);
		const card = await placeCard(backlog, project);
		const before = await card.row();

		const asked = await card.send("in_progress");
		expect(asked.status).toBe(409);
		expect(asked.body.code).toBe("column_choice");
		expect(asked.body.columns.map((c: { id: number }) => c.id)).toEqual([
			doing,
			waiting,
		]);
		const refused = await card.send("in_progress", { columnId: backlog });
		expect(refused.body.code).toBe("column_status_mismatch");
		const missing = await card.send("todo");
		expect(missing.body).toEqual({
			error: 'No column of this workflow has the status "Todo".',
			code: "status_column_unmappable",
		});
		expect(await card.row()).toEqual(before);

		await card.send("in_progress", { columnId: waiting }).then((res) => {
			expect(res.status).toBe(200);
		});
		expect((await card.row()).column_id).toBe(waiting);
		const assignees = await pool.query(
			"SELECT user_id FROM card_assignees WHERE card_id = $1",
			[card.id],
		);
		expect(assignees.rows).toEqual([{ user_id: mockTestUser.id }]);
		// Already in a column of the status, the card stays.
		expect((await card.send("in_progress")).status).toBe(200);
		expect((await card.row()).column_id).toBe(waiting);
	});

	it("holds the WIP limit of the chosen column", async () => {
		const support = await insertProject(WORKSPACE_ID, "Support");
		const [inbox, , waiting] = await insertProjectColumns(
			WORKSPACE_ID,
			support,
			[
				{ title: "Inbox", role: "backlog" },
				{ title: "Working" },
				{ title: "Waiting", wipLimit: 1 },
			],
		);
		await pool.query(
			`INSERT INTO cards (workspace_id, column_id, project_id, title, position,
			   status_id, key_number)
			 VALUES ($1, $2, $3, 'Full', 100, $4, 8)`,
			[WORKSPACE_ID, waiting, support, await statusId("in_progress")],
		);
		const card = await placeCard(inbox, support);
		const res = await card.send("in_progress", { columnId: waiting });
		expect(res.status).toBe(409);
		expect(res.body.reason).toBe("wip_limit_reached");
		expect((await card.row()).column_id).toBe(inbox);
	});

	it("takes the first column for an automatic change", async () => {
		const [backlog, doing] = await insertColumns([
			{ title: "Backlog", position: 10, isDone: false },
			{
				title: "Doing",
				position: 20,
				isDone: false,
				statusRole: "in_progress",
			},
			{
				title: "Review",
				position: 30,
				isDone: false,
				statusRole: "in_progress",
			},
		]);
		const card = await placeCard(backlog, null);
		const target = await statusId("in_progress");
		const result = await db.transaction().execute((trx) =>
			applyBoardCardStatusChange(trx, {
				workspaceId: WORKSPACE_ID,
				actor: mockTestUser,
				cardId: card.id,
				targetStatusId: target,
				enforceWip: false,
			}),
		);
		expect(result).toMatchObject({ kind: "ok", moved: true });
		expect((await card.row()).column_id).toBe(doing);
	});
});
