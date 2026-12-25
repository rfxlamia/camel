import { describe, expect, it, vi } from "vitest";
import * as routeHelpers from "../../lib/helpers.js";
import { insertSpareColumns } from "../../lib/spare-columns.test-support.js";
import {
	addCard,
	app,
	cardActivities,
	columns,
	insertColumns,
	installDatabaseHooks,
	mockPublishEvent,
	mockTestUser,
	pool,
	readCard,
	request,
	statusId,
	trackerEventCount,
	WORKSPACE_ID,
} from "./columns-is-done-remap.test-support.js";

installDatabaseHooks();

describe.skipIf(!process.env.RUN_INTEGRATION)(
	"column is_done remapping — consistency and failure safety",
	() => {
		it("rejects a stale card patch after a remap", async () => {
			await insertSpareColumns(WORKSPACE_ID);
			const [inbox, done] = await insertColumns([
				{ title: "Inbox", position: 1000, isDone: false },
				{ title: "Done", position: 2000, isDone: true },
			]);
			const cardId = await addCard(done, "done");
			await request(app)
				.patch(`/api/workspaces/${WORKSPACE_ID}/columns/${inbox}`)
				.send({ isDone: true });
			const response = await request(app)
				.patch(`/api/workspaces/${WORKSPACE_ID}/cards/${cardId}`)
				.send({ title: "stale", version: 1 });
			expect(response.status).toBe(409);
		});

		it("rolls back card, activity, column, and publish state after mutation", async () => {
			await insertSpareColumns(WORKSPACE_ID);
			const [inbox, finished] = await insertColumns([
				{ title: "Inbox", position: 1000, isDone: false },
				{ title: "Finished", position: 2000, isDone: true },
			]);
			const cardId = await addCard(inbox, "backlog");
			const beforeCard = await readCard(cardId);
			const beforeColumns = await columns();
			const beforeActivities = await cardActivities([cardId]);
			const original = routeHelpers.recordActivity;
			const spy = vi
				.spyOn(routeHelpers, "recordActivity")
				.mockImplementationOnce(async (...args) => {
					await original(...args);
					throw new Error("injected transaction failure after activity");
				});
			try {
				const response = await request(app)
					.patch(`/api/workspaces/${WORKSPACE_ID}/columns/${inbox}`)
					.send({ isDone: true });
				expect(response.status).toBe(500);
				expect(await readCard(cardId)).toEqual(beforeCard);
				expect(await columns()).toEqual(beforeColumns);
				expect(await cardActivities([cardId])).toEqual(beforeActivities);
				expect(await trackerEventCount()).toBe(0);
				expect(mockPublishEvent).not.toHaveBeenCalled();
			} finally {
				spy.mockRestore();
			}
			expect(finished).toBeGreaterThan(inbox);
		});

		it("serializes human card creation with concurrent is_done remapping", async () => {
			await insertSpareColumns(WORKSPACE_ID);
			const [inbox, finished] = await insertColumns([
				{ title: "Inbox", position: 1000, isDone: false },
				{ title: "Finished", position: 2000, isDone: true },
			]);
			await pool.query(
				"UPDATE workspaces SET tracker_key_counter = 0 WHERE id = $1",
				[WORKSPACE_ID],
			);

			const [postResponse, patchResponse] = await Promise.all([
				request(app)
					.post(`/api/workspaces/${WORKSPACE_ID}/cards`)
					.send({ columnId: inbox, title: "Racing card" }),
				request(app)
					.patch(`/api/workspaces/${WORKSPACE_ID}/columns/${inbox}`)
					.send({ isDone: true }),
			]);

			expect(postResponse.status).toBe(201);
			expect(patchResponse.status).toBe(200);
			expect(patchResponse.body).toMatchObject({
				id: inbox,
				is_done: true,
			});

			const finalColumns = await columns();
			expect(finalColumns.filter((column) => column.is_done)).toEqual([
				expect.objectContaining({ id: inbox, is_done: true }),
			]);
			expect(
				finalColumns.find((column) => column.id === finished)?.is_done,
			).toBe(false);

			const cardRows = await pool.query<{
				id: number;
				column_id: number;
				key_number: number;
				status_id: number;
				version: number;
				deleted_at: Date | null;
			}>(
				"SELECT id, column_id, key_number, status_id, version, deleted_at FROM cards WHERE workspace_id = $1",
				[WORKSPACE_ID],
			);
			expect(cardRows.rows).toHaveLength(1);
			expect(cardRows.rows[0]).toMatchObject({
				column_id: inbox,
				key_number: 1,
				status_id: await statusId("done"),
				deleted_at: null,
			});
			expect([1, 2]).toContain(cardRows.rows[0]!.version);
			const keyRows = await pool.query<{ n: number }>(
				"SELECT count(*)::int AS n FROM cards WHERE workspace_id = $1 AND key_number = 1",
				[WORKSPACE_ID],
			);
			expect(keyRows.rows).toEqual([{ n: 1 }]);
			expect(await cardActivities([cardRows.rows[0]!.id])).toEqual(
				expect.arrayContaining([
					expect.objectContaining({ event_type: "create" }),
				]),
			);
		});

		it("serializes concurrent true/false changes on the workspace row", async () => {
			const [a, b] = await insertColumns([
				{ title: "A", position: 1000, isDone: false },
				{ title: "B", position: 2000, isDone: false },
				// A is not the only Backlog, so it may become Done (#472).
				{ title: "C", position: 3000, isDone: false, statusRole: "backlog" },
			]);
			const aCard = await addCard(a, "backlog");
			const bCard = await addCard(b, "todo");
			const doneId = await statusId("done");
			const todoId = await statusId("todo");
			const beforeUpdate = Date.now();
			const responses = await Promise.all([
				request(app)
					.patch(`/api/workspaces/${WORKSPACE_ID}/columns/${a}`)
					.send({ isDone: true }),
				request(app)
					.patch(`/api/workspaces/${WORKSPACE_ID}/columns/${b}`)
					.send({ isDone: false }),
			]);
			expect(responses.every((response) => response.status === 200)).toBe(true);
			const doneColumns = (await columns()).filter((column) => column.is_done);
			expect(doneColumns).toHaveLength(1);
			expect(doneColumns[0].id).toBe(a);

			const finalA = await readCard(aCard);
			const finalB = await readCard(bCard);
			expect(finalA).toMatchObject({
				column_id: a,
				status_id: doneId,
				version: 2,
				done_at: expect.any(Date),
			});
			// B keeps its own role; A becoming Done does not reflow it (#284).
			expect(finalB).toMatchObject({
				column_id: b,
				status_id: todoId,
				version: 1,
				started_at: null,
				done_at: null,
			});
			expect(finalA.started_at?.getTime()).toBeGreaterThanOrEqual(
				beforeUpdate - 1000,
			);
			const activities = await cardActivities([aCard, bCard]);
			expect(activities).toHaveLength(1);
			expect(activities.map((event) => event.card_id)).toEqual([aCard]);
			expect(await trackerEventCount()).toBe(0);

			const published = mockPublishEvent.mock.calls.map((call) => call[1]);
			expect(
				published.filter((event) => event.type === "card.updated"),
			).toEqual([
				{
					type: "card.updated",
					actor: mockTestUser,
					cardId: aCard,
					payload: {
						columnId: a,
						statusId: doneId,
						version: 2,
						startedAt: finalA.started_at?.toISOString(),
						doneAt: finalA.done_at?.toISOString(),
					},
				},
			]);
			expect(
				published.filter((event) => event.type === "column.updated"),
			).toHaveLength(2);
		});
	},
);
