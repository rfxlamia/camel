// #472 (AC7): the workspace Board lists the cards of customized projects apart
// from its own columns.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/board/board-guests.integration.test.ts
import "dotenv/config";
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

async function card(
	title: string,
	column: number,
	project: number | null,
	position: number,
	deleted = false,
) {
	const { rows } = await pool.query<{ id: number }>(
		`INSERT INTO cards (workspace_id, column_id, project_id, item_type, title,
		   position, status_id, deleted_at)
		 VALUES ($1, $2, $3, 'task', $4, $5, $6, $7) RETURNING id`,
		[
			WORKSPACE_ID,
			column,
			project,
			title,
			position,
			await statusId("backlog"),
			deleted ? new Date() : null,
		],
	);
	return rows[0].id;
}

const board = async (query = "") => {
	const res = await request(app).get(
		`/api/workspaces/${WORKSPACE_ID}/board${query}`,
	);
	expect(res.status).toBe(200);
	return res.body;
};

describe.skipIf(!process.env.RUN_INTEGRATION)("guest cards of a Board", () => {
	beforeEach(() => deleteProjects(WORKSPACE_ID));

	it("orders them by project, column and position, outside the columns", async () => {
		const [shared] = await insertColumns([
			{ title: "Backlog", position: 1000, isDone: false },
		]);
		const first = await insertProject(WORKSPACE_ID, "First");
		const second = await insertProject(WORKSPACE_ID, "Second");
		await pool.query(
			"UPDATE tracker_projects SET position = $2 WHERE id = $1",
			[second, 1],
		);
		const [inbox, working] = await insertProjectColumns(WORKSPACE_ID, first, [
			{ title: "Inbox", role: "backlog" },
			{ title: "Working" },
		]);
		const [queue] = await insertProjectColumns(WORKSPACE_ID, second, [
			{ title: "Queue", role: "todo" },
		]);
		const own = await card("Own", shared, null, 100);
		const later = await card("Later", working, first, 100);
		const second2 = await card("Inbox 2", inbox, first, 200);
		const second1 = await card("Inbox 1", inbox, first, 100);
		const leading = await card("Queued", queue, second, 900);
		await card("Gone", inbox, first, 50, true);

		const body = await board();

		expect(body.guests.map((c: { id: number }) => c.id)).toEqual([
			leading,
			second1,
			second2,
			later,
		]);
		expect(body.guests[0]).toMatchObject({
			title: "Queued",
			columnId: queue,
			projectId: second,
		});
		expect(body.guestColumns).toContainEqual(
			expect.objectContaining({
				id: queue,
				title: "Queue",
				projectId: second,
				statusRole: "todo",
				isDone: false,
			}),
		);
		expect(body.columns.map((c: { id: number }) => c.id)).toEqual([shared]);
		expect(body.columns[0].cards.map((c: { id: number }) => c.id)).toEqual([
			own,
		]);

		const project = await board(`?projectId=${first}`);
		expect(project.guests).toBeUndefined();
		expect(project.guestColumns).toBeUndefined();
	});

	it("is empty without customized projects", async () => {
		await insertColumns([{ title: "Backlog", position: 1000, isDone: false }]);
		const body = await board();
		expect(body.guests).toEqual([]);
		expect(body.guestColumns).toEqual([]);
	});
});
