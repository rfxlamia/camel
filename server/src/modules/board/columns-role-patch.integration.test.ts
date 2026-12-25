// Integration coverage for #284: PATCH /columns/:id statusRole remaps live
// cards in one transaction with versions, activity, and events (AC2b, AC4b).
import "dotenv/config";
import { describe, expect, it } from "vitest";
import { insertSpareColumns } from "../../lib/spare-columns.test-support.js";
import {
	addCard,
	app,
	cardActivities,
	columns,
	insertColumns,
	installDatabaseHooks,
	mockPublishEvent,
	pool,
	readCard,
	request,
	statusId,
	WORKSPACE_ID,
} from "./columns-is-done-remap.test-support.js";

installDatabaseHooks();

const STARTED = "2026-01-02T00:00:00.000Z";

function patchColumn(columnId: number, body: Record<string, unknown>) {
	return request(app)
		.patch(`/api/workspaces/${WORKSPACE_ID}/columns/${columnId}`)
		.send(body);
}

function publishedTypes() {
	return mockPublishEvent.mock.calls.map(
		(call) => (call[1] as { type: string }).type,
	);
}

async function columnRole(columnId: number) {
	const result = await pool.query<{ status_role: string; is_done: boolean }>(
		"SELECT status_role, is_done FROM columns WHERE id = $1",
		[columnId],
	);
	return result.rows[0];
}

describe.skipIf(!process.env.RUN_INTEGRATION)("column statusRole patch", () => {
	it("remaps live cards in the column in place with versions, activity and events", async () => {
		await insertSpareColumns(WORKSPACE_ID);
		const [inbox, doing] = await insertColumns([
			{ title: "Inbox", position: 1000, isDone: false, statusRole: "backlog" },
			{
				title: "Doing",
				position: 2000,
				isDone: false,
				statusRole: "in_progress",
			},
		]);
		const fresh = await addCard(inbox, "backlog");
		const started = await addCard(inbox, "backlog", 3, STARTED);
		const deleted = await addCard(inbox, "backlog");
		await pool.query("UPDATE cards SET deleted_at = now() WHERE id = $1", [
			deleted,
		]);
		const other = await addCard(doing, "in_progress");
		const otherBefore = await readCard(other);
		const todoId = await statusId("todo");

		const response = await patchColumn(inbox, { statusRole: "todo" });

		expect(response.status).toBe(200);
		expect(response.body).toMatchObject({ id: inbox, status_role: "todo" });
		const freshAfter = await readCard(fresh);
		expect(freshAfter).toMatchObject({
			status_id: todoId,
			version: 2,
			done_at: null,
		});
		expect(freshAfter.started_at).toBeInstanceOf(Date);
		const startedAfter = await readCard(started);
		expect(startedAfter).toMatchObject({ status_id: todoId, version: 4 });
		expect(startedAfter.started_at?.toISOString()).toBe(STARTED);
		expect(await readCard(deleted)).toMatchObject({
			status_id: await statusId("backlog"),
			version: 1,
		});
		expect(await readCard(other)).toEqual(otherBefore);

		const activities = await cardActivities([fresh, started, deleted, other]);
		expect(activities.map((event) => event.card_id).sort()).toEqual(
			[fresh, started].sort(),
		);
		const columnActivity = await pool.query<{
			payload: Record<string, unknown>;
		}>(
			`SELECT payload FROM card_events
				 WHERE workspace_id = $1 AND card_id IS NULL ORDER BY id DESC LIMIT 1`,
			[WORKSPACE_ID],
		);
		expect(columnActivity.rows[0]?.payload).toMatchObject({
			columnId: inbox,
			statusRole: "todo",
		});
		expect(columnActivity.rows[0]?.payload).not.toHaveProperty("isDone");

		expect(publishedTypes()).toEqual([
			"card.updated",
			"card.updated",
			"column.updated",
		]);
		const columnEvent = mockPublishEvent.mock.calls.at(-1)?.[1] as {
			payload: Record<string, unknown>;
		};
		expect(columnEvent.payload).toMatchObject({ statusRole: "todo" });
	});

	it("stamps a NULL started_at when a column becomes in_progress", async () => {
		await insertSpareColumns(WORKSPACE_ID);
		const [inbox] = await insertColumns([
			{ title: "Inbox", position: 1000, isDone: false, statusRole: "backlog" },
		]);
		const card = await addCard(inbox, "backlog");

		expect(
			(await patchColumn(inbox, { statusRole: "in_progress" })).status,
		).toBe(200);

		const after = await readCard(card);
		expect(after.status_id).toBe(await statusId("in_progress"));
		expect(after.started_at).toBeInstanceOf(Date);
	});

	it("stores a Done column's role without touching its cards, then lands there", async () => {
		await insertSpareColumns(WORKSPACE_ID);
		const [, finished] = await insertColumns([
			{ title: "Inbox", position: 1000, isDone: false, statusRole: "backlog" },
			{
				title: "Finished",
				position: 2000,
				isDone: true,
				statusRole: "in_progress",
			},
		]);
		const card = await addCard(finished, "done", 1, STARTED, STARTED);

		const roleOnly = await patchColumn(finished, { statusRole: "todo" });
		expect(roleOnly.status).toBe(200);
		expect(await columnRole(finished)).toEqual({
			status_role: "todo",
			is_done: true,
		});
		expect(await readCard(card)).toMatchObject({
			status_id: await statusId("done"),
			version: 1,
		});
		expect(publishedTypes()).toEqual(["column.updated"]);

		expect((await patchColumn(finished, { isDone: false })).status).toBe(200);
		const after = await readCard(card);
		expect(after.status_id).toBe(await statusId("todo"));
		expect(after.done_at).toBeNull();
		expect(after.started_at?.toISOString()).toBe(STARTED);
	});

	it("clears Done and sets the role in one request", async () => {
		await insertSpareColumns(WORKSPACE_ID);
		const [, finished] = await insertColumns([
			{ title: "Inbox", position: 1000, isDone: false, statusRole: "backlog" },
			{
				title: "Finished",
				position: 2000,
				isDone: true,
				statusRole: "in_progress",
			},
		]);
		const unstarted = await addCard(finished, "done", 1, null, STARTED);
		const started = await addCard(finished, "done", 1, STARTED, STARTED);

		const response = await patchColumn(finished, {
			isDone: false,
			statusRole: "backlog",
		});

		expect(response.status).toBe(200);
		expect(response.body).toMatchObject({
			is_done: false,
			status_role: "backlog",
		});
		const backlogId = await statusId("backlog");
		expect(await readCard(unstarted)).toMatchObject({
			status_id: backlogId,
			version: 2,
			started_at: null,
			done_at: null,
		});
		const startedAfter = await readCard(started);
		expect(startedAfter).toMatchObject({ status_id: backlogId, done_at: null });
		expect(startedAfter.started_at?.toISOString()).toBe(STARTED);
	});

	it("marks a column Done with a role, clearing the previous Done column", async () => {
		await insertSpareColumns(WORKSPACE_ID);
		const [inbox, finished] = await insertColumns([
			{ title: "Inbox", position: 1000, isDone: false, statusRole: "backlog" },
			{ title: "Finished", position: 2000, isDone: true, statusRole: "todo" },
		]);

		const response = await patchColumn(inbox, {
			isDone: true,
			statusRole: "todo",
		});

		expect(response.status).toBe(200);
		expect(await columnRole(inbox)).toEqual({
			status_role: "todo",
			is_done: true,
		});
		expect((await columns()).find((c) => c.id === finished)?.is_done).toBe(
			false,
		);
	});

	it("updates other fields alongside the role", async () => {
		await insertSpareColumns(WORKSPACE_ID);
		const [inbox] = await insertColumns([
			{ title: "Inbox", position: 1000, isDone: false, statusRole: "backlog" },
		]);

		const response = await patchColumn(inbox, {
			statusRole: "todo",
			title: "Ready",
		});

		expect(response.status).toBe(200);
		expect(response.body).toMatchObject({
			title: "Ready",
			status_role: "todo",
		});
	});

	it("does not touch cards when the role is unchanged", async () => {
		const [inbox] = await insertColumns([
			{ title: "Inbox", position: 1000, isDone: false, statusRole: "backlog" },
		]);
		const card = await addCard(inbox, "backlog");

		expect((await patchColumn(inbox, { statusRole: "backlog" })).status).toBe(
			200,
		);

		expect((await readCard(card)).version).toBe(1);
		expect(publishedTypes()).toEqual(["column.updated"]);
	});

	it("rejects invalid roles with 400", async () => {
		const [inbox] = await insertColumns([
			{ title: "Inbox", position: 1000, isDone: false, statusRole: "backlog" },
		]);
		for (const statusRole of ["done", 5, null]) {
			const response = await patchColumn(inbox, { statusRole });
			expect(response.status, String(statusRole)).toBe(400);
			expect(response.body.error).toBe(
				"statusRole must be backlog, todo, or in_progress",
			);
		}
		expect((await columnRole(inbox)).status_role).toBe("backlog");
	});

	it("returns 404 for an agent-board column", async () => {
		const board = await pool.query<{ id: number }>(
			`INSERT INTO agent_boards (workspace_id, user_id, original_intent)
				 SELECT $1, owner_user_id, 'fixture' FROM workspaces WHERE id = $1
				 RETURNING id`,
			[WORKSPACE_ID],
		);
		const agentColumn = await pool.query<{ id: number }>(
			`INSERT INTO columns (workspace_id, board_id, title, position)
				 VALUES ($1, $2, 'Agent', 1) RETURNING id`,
			[WORKSPACE_ID, board.rows[0].id],
		);

		const response = await patchColumn(agentColumn.rows[0].id, {
			statusRole: "todo",
		});

		expect(response.status).toBe(404);
		await pool.query("DELETE FROM agent_boards WHERE id = $1", [
			board.rows[0].id,
		]);
	});
});
