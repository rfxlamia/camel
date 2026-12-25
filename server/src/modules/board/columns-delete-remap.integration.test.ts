// Integration coverage for transactional column delete status remapping.
import { deleteColumnAndCards } from "../../lib/delete-column.test-support.js";
import "dotenv/config";
import { describe, expect, it } from "vitest";
import { derivePrefix, formatKey } from "../../core/tracker-key.js";
import { insertSpareColumns } from "../../lib/spare-columns.test-support.js";
import {
	addCard,
	app,
	insertColumns,
	installDatabaseHooks,
	mockPublishEvent,
	mockTestUser,
	pool,
	readCard,
	request,
	statusId,
	WORKSPACE_ID,
} from "./columns-is-done-remap.test-support.js";

installDatabaseHooks();

describe.skipIf(!process.env.RUN_INTEGRATION)(
	"column delete — status remap and events",
	() => {
		it("keeps surviving card statuses, soft-deletes deleted-column cards, and publishes events", async () => {
			const [backlog, todo, doing, done] = await insertColumns([
				{ title: "Backlog", position: 1000, isDone: false },
				{ title: "Todo", position: 2000, isDone: false },
				{ title: "Doing", position: 3000, isDone: false },
				{ title: "Done", position: 4000, isDone: true },
			]);

			const backlogCard = await addCard(backlog, "backlog");
			const todoCard = await addCard(todo, "todo");
			const doingCard = await addCard(doing, "in_progress");
			await addCard(done, "done");

			const beforeBacklog = await readCard(backlogCard);
			const beforeDoing = await readCard(doingCard);

			const response = await deleteColumnAndCards(
				app,
				`/api/workspaces/${WORKSPACE_ID}/columns/${todo}`,
			);
			expect(response.status).toBe(204);

			const deletedTodoCard = await pool.query(
				"SELECT 1 FROM cards WHERE id = $1 AND deleted_at IS NULL",
				[todoCard],
			);
			expect(deletedTodoCard.rows).toHaveLength(0);

			const backlogAfter = await readCard(backlogCard);
			const doingAfter = await readCard(doingCard);
			// Roles do not depend on position, so other columns keep their slot (#284).
			expect(backlogAfter.status_id).toBe(await statusId("backlog"));
			expect(backlogAfter.version).toBe(beforeBacklog.version);
			expect(doingAfter.status_id).toBe(await statusId("in_progress"));
			expect(doingAfter.version).toBe(beforeDoing.version);

			const published = mockPublishEvent.mock.calls.map((call) => call[1]);
			expect(
				published.filter(
					(event) => (event as { type?: string }).type === "card.updated",
				),
			).toEqual([]);
			expect(published).toEqual(
				expect.arrayContaining([
					expect.objectContaining({
						type: "column.deleted",
						actor: mockTestUser,
						payload: { columnTitle: "Todo" },
					}),
				]),
			);
		});

		it("announces each deleted card after the commit (#409, S3.9)", async () => {
			await insertSpareColumns(WORKSPACE_ID);
			const [todo, doing] = await insertColumns([
				{ title: "Todo", position: 1000, isDone: false },
				{ title: "Doing", position: 2000, isDone: false },
			]);
			const [first, second, gone] = [
				await addCard(todo, "todo"),
				await addCard(todo, "todo"),
				await addCard(todo, "todo"),
			];
			await addCard(doing, "in_progress");
			for (const [id, number] of [
				[first, 9101],
				[second, 9102],
			])
				await pool.query("UPDATE cards SET key_number = $2 WHERE id = $1", [
					id,
					number,
				]);
			await pool.query("UPDATE cards SET deleted_at = now() WHERE id = $1", [
				gone,
			]);
			const { rows } = await pool.query(
				"SELECT name FROM workspaces WHERE id = $1",
				[WORKSPACE_ID],
			);
			const prefix = derivePrefix(rows[0].name);
			/** What another connection sees when each event is sent. */
			const left: number[] = [];
			mockPublishEvent.mockImplementation(async () => {
				const cards = await pool.query(
					"SELECT 1 FROM cards WHERE column_id = $1 AND deleted_at IS NULL",
					[todo],
				);
				left.push(cards.rows.length);
			});
			const response = await deleteColumnAndCards(
				app,
				`/api/workspaces/${WORKSPACE_ID}/columns/${todo}`,
			).finally(() => mockPublishEvent.mockResolvedValue(undefined));
			expect(response.status).toBe(204);
			const deleted = (cardId: number, keyNumber: number) => ({
				type: "card.deleted",
				cardId,
				payload: { key: formatKey(prefix, keyNumber) },
				actor: mockTestUser,
			});
			expect(mockPublishEvent.mock.calls.map((call) => call[1])).toEqual([
				deleted(first, 9101),
				deleted(second, 9102),
				{
					type: "column.deleted",
					actor: mockTestUser,
					payload: { columnTitle: "Todo" },
				},
			]);
			expect(left).toEqual([0, 0, 0]);
		});

		it("returns 404 when deleting an agent-board column through the human route", async () => {
			const board = await pool.query<{ id: number }>(
				`INSERT INTO agent_boards (workspace_id, user_id, original_intent, execution_status)
				 VALUES ($1, $2, 'test board', 'done') RETURNING id`,
				[WORKSPACE_ID, mockTestUser.id],
			);
			const agentColumn = await pool.query<{ id: number }>(
				`INSERT INTO columns (workspace_id, board_id, title, position, slug)
				 VALUES ($1, $2, 'Agent Inbox', 1000, 'inbox') RETURNING id`,
				[WORKSPACE_ID, board.rows[0].id],
			);

			const response = await request(app).delete(
				`/api/workspaces/${WORKSPACE_ID}/columns/${agentColumn.rows[0].id}`,
			);
			expect(response.status).toBe(404);
			expect(mockPublishEvent).not.toHaveBeenCalled();
		});
	},
);
