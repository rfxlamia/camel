// #472: deleting a column retires it, so no card history is lost and nothing
// offers or chooses the column any more.
import { deleteColumnAndCards } from "../../lib/delete-column.test-support.js";
import "dotenv/config";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { derivePrefix, formatKey } from "../../core/tracker-key.js";
import { domainBus, EVENTS } from "../../events.js";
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

async function board() {
	const res = await request(app).get(`${base}/board`);
	return res.body.columns as Array<{ id: number; title: string }>;
}

async function cardRow(id: number) {
	const { rows } = await pool.query(
		"SELECT column_id, deleted_at FROM cards WHERE id = $1",
		[id],
	);
	return rows[0];
}

const board4 = () =>
	insertColumns([
		{ title: "Backlog", position: 1000, isDone: false },
		{ title: "Todo", position: 2000, isDone: false },
		{ title: "Doing", position: 3000, isDone: false },
		{ title: "Done", position: 4000, isDone: true },
	]);

describe.skipIf(!process.env.RUN_INTEGRATION)("retired columns", () => {
	it("keeps the rows and history, soft-deletes the live cards and announces them", async () => {
		const [backlog, todo] = await board4();
		const moved = await addCard(backlog, "backlog");
		await request(app)
			.post(`${base}/cards/${moved}/move`)
			.send({ toColumnId: todo, index: 0 })
			.expect(200);
		const canceled = await addCard(todo, "canceled", 2);
		const deletedEvents = vi.fn();
		domainBus.on(EVENTS.CARD_DELETED, deletedEvents);

		expect(
			(await deleteColumnAndCards(app, `${base}/columns/${todo}`)).status,
		).toBe(204);
		domainBus.off(EVENTS.CARD_DELETED, deletedEvents);

		const column = await pool.query(
			"SELECT retired_at FROM columns WHERE id = $1",
			[todo],
		);
		expect(column.rows[0].retired_at).toBeInstanceOf(Date);
		for (const id of [moved, canceled]) {
			expect(await cardRow(id)).toEqual({
				column_id: todo,
				deleted_at: expect.any(Date),
			});
		}
		const events = await pool.query(
			`SELECT card_id, event_type, from_column_id, to_column_id
			 FROM card_events WHERE workspace_id = $1 AND event_type IN ('move', 'delete')
			   AND (card_id IS NOT NULL OR payload ? 'cardTitle')
			 ORDER BY id`,
			[WORKSPACE_ID],
		);
		expect(events.rows).toEqual([
			{
				card_id: moved,
				event_type: "move",
				from_column_id: backlog,
				to_column_id: todo,
			},
			// Like a single deletion, the entry names the card in its payload only.
			{
				card_id: null,
				event_type: "delete",
				from_column_id: todo,
				to_column_id: null,
			},
			{
				card_id: null,
				event_type: "delete",
				from_column_id: todo,
				to_column_id: null,
			},
		]);
		const feed = await request(app).get(`${base}/activity`).expect(200);
		expect(JSON.stringify(feed.body)).toContain("Todo");
		expect(
			deletedEvents.mock.calls.map(([event]) => event.payload.cardId),
		).toEqual([canceled, moved]); // column order
	});

	it("is absent from the board and refused as a target of every write", async () => {
		const [backlog, todo] = await board4();
		const card = await addCard(backlog, "backlog");
		expect(
			(await deleteColumnAndCards(app, `${base}/columns/${todo}`)).status,
		).toBe(204);

		expect((await board()).map((column) => column.id)).not.toContain(todo);
		await request(app)
			.post(`${base}/cards/${card}/move`)
			.send({ toColumnId: todo, index: 0 })
			.expect(404);
		await request(app)
			.patch(`${base}/columns/${todo}`)
			.send({ title: "Again" })
			.expect(404);
		await request(app)
			.patch(`${base}/columns/${todo}`)
			.send({ isDone: true })
			.expect(404);
		await request(app).delete(`${base}/columns/${todo}`).expect(404);
	});

	it("is skipped when the server chooses a column", async () => {
		const [first, second] = await insertColumns([
			{ title: "Inbox", position: 1000, isDone: false },
			{ title: "Ideas", position: 2000, isDone: false, statusRole: "backlog" },
		]);
		expect(
			(await deleteColumnAndCards(app, `${base}/columns/${first}`)).status,
		).toBe(204);

		const created = await request(app)
			.post(`${base}/cards`)
			.send({ title: "New", columnId: second })
			.expect(201);
		expect((await cardRow(created.body.id)).column_id).toBe(second);
	});

	it("is not a destination of a status change", async () => {
		const [backlog, todo] = await board4();
		const id = await addCard(backlog, "backlog");
		await pool.query("UPDATE cards SET key_number = 1 WHERE id = $1", [id]);
		expect(
			(await deleteColumnAndCards(app, `${base}/columns/${todo}`)).status,
		).toBe(204);
		const workspace = await pool.query<{ name: string }>(
			"SELECT name FROM workspaces WHERE id = $1",
			[WORKSPACE_ID],
		);

		const res = await request(app)
			.patch(
				`${base}/work-items/${formatKey(derivePrefix(workspace.rows[0].name), 1)}`,
			)
			.send({ statusId: await statusId("todo"), version: 1 });

		expect(res.status).toBe(409);
		expect(res.body.code).toBe("status_column_unmappable");
		expect((await cardRow(id)).column_id).toBe(backlog);
	});

	// Retired by hand: the routes never retire the last Backlog or Done.
	it("leaves the workspace free for a template and for new default roles", async () => {
		const [only] = await insertColumns([
			{ title: "Old", position: 1000, isDone: false },
		]);
		await pool.query("UPDATE columns SET retired_at = now() WHERE id = $1", [
			only,
		]);

		const added = await request(app)
			.post(`${base}/columns`)
			.send({ title: "Fresh" })
			.expect(201);
		expect(added.body.status_role).toBe("backlog");
		await pool.query("UPDATE columns SET retired_at = now() WHERE id = $1", [
			added.body.id,
		]);
		await request(app)
			.post(`${base}/columns/batch`)
			.send({
				columns: [
					{ title: "Backlog", isDone: false, color: null },
					{ title: "Done", isDone: true, color: null },
				],
			})
			.expect(201);
		expect((await board()).map((column) => column.title)).toEqual([
			"Backlog",
			"Done",
		]);
	});

	it("keeps retired columns when the schema is applied again", async () => {
		const [backlog, todo] = await board4();
		expect(
			(await deleteColumnAndCards(app, `${base}/columns/${todo}`)).status,
		).toBe(204);
		const read = () =>
			pool.query(
				"SELECT id, retired_at, status_role FROM columns WHERE id = ANY($1::int[]) ORDER BY id",
				[[backlog, todo]],
			);
		const before = (await read()).rows;

		const schema = readFileSync(
			new URL("../../db/schema.sql", import.meta.url),
			"utf8",
		);
		await pool.query(schema);
		await pool.query(schema);

		expect((await read()).rows).toEqual(before);
	});
});
