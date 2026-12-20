// Integration coverage for #284: Board card status follows the destination
// column's saved role, not its display position.
import "dotenv/config";
import { describe, expect, it } from "vitest";
import {
	app,
	insertColumns,
	installDatabaseHooks,
	pool,
	readCard,
	request,
	statusId,
	WORKSPACE_ID,
} from "./columns-is-done-remap.test-support.js";

installDatabaseHooks();

async function createCard(columnId: number, title: string) {
	const response = await request(app)
		.post(`/api/workspaces/${WORKSPACE_ID}/cards`)
		.send({ columnId, title });
	expect(response.status).toBe(201);
	return response.body.id as number;
}

async function moveCard(cardId: number, toColumnId: number) {
	const response = await request(app)
		.post(`/api/workspaces/${WORKSPACE_ID}/cards/${cardId}/move`)
		.send({ toColumnId, index: 0, version: (await readCard(cardId)).version });
	expect(response.status).toBe(200);
}

describe.skipIf(!process.env.RUN_INTEGRATION)(
	"column roles drive Board card status",
	() => {
		it("creates in Backlog and moves cards by the destination role", async () => {
			// Display order disagrees with the roles on purpose.
			const [doing, inbox, ready, finished] = await insertColumns([
				{
					title: "Doing",
					position: 1000,
					isDone: false,
					statusRole: "in_progress",
				},
				{
					title: "Inbox",
					position: 2000,
					isDone: false,
					statusRole: "backlog",
				},
				{ title: "Ready", position: 3000, isDone: false, statusRole: "todo" },
				{
					title: "Finished",
					position: 4000,
					isDone: true,
					statusRole: "backlog",
				},
			]);

			const expectations: Array<[number, string]> = [
				[doing, "in_progress"],
				[inbox, "backlog"],
				[ready, "todo"],
				[finished, "done"],
			];
			for (const [columnId, slot] of expectations) {
				const cardId = await createCard(columnId, `Created ${slot}`);
				expect(await readCard(cardId), slot).toMatchObject({
					column_id: inbox,
					status_id: await statusId("backlog"),
				});
			}

			const mover = await createCard(inbox, "Mover");
			for (const [columnId, slot] of [
				[ready, "todo"],
				[doing, "in_progress"],
				[finished, "done"],
				[inbox, "backlog"],
			] as const) {
				await moveCard(mover, columnId);
				const card = await readCard(mover);
				expect(card.column_id).toBe(columnId);
				expect(card.status_id, slot).toBe(await statusId(slot));
			}
		});

		it("keeps statuses when display order changes or a column is added", async () => {
			const [inbox, ready, doing] = await insertColumns([
				{
					title: "Inbox",
					position: 1000,
					isDone: false,
					statusRole: "backlog",
				},
				{ title: "Ready", position: 2000, isDone: false, statusRole: "todo" },
				{
					title: "Doing",
					position: 3000,
					isDone: false,
					statusRole: "in_progress",
				},
			]);
			const cards = [
				await createCard(inbox, "A"),
				await createCard(ready, "B"),
				await createCard(doing, "C"),
			];
			await moveCard(cards[1], ready);
			await moveCard(cards[2], doing);
			const before = await Promise.all(cards.map(readCard));

			// Reverse the display order; no route exposes this yet.
			await pool.query(
				"UPDATE columns SET position = 10000 - position WHERE workspace_id = $1",
				[WORKSPACE_ID],
			);
			const added = await request(app)
				.post(`/api/workspaces/${WORKSPACE_ID}/columns`)
				.send({ title: "Review" });
			expect(added.status).toBe(201);

			const after = await Promise.all(cards.map(readCard));
			expect(after.map((card) => [card.status_id, card.version])).toEqual(
				before.map((card) => [card.status_id, card.version]),
			);

			const created = await createCard(doing, "After reorder");
			expect((await readCard(created)).column_id).toBe(inbox);
			await moveCard(created, doing);
			expect((await readCard(created)).status_id).toBe(
				await statusId("in_progress"),
			);
			await moveCard(created, inbox);
			expect((await readCard(created)).status_id).toBe(
				await statusId("backlog"),
			);
		});
	},
);
