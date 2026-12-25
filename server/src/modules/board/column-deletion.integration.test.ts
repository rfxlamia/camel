// #472 (R0, R5): deleting a column moves the checked cards and deletes the rest,
// after a preview whose token must still be current.
import "dotenv/config";
import { describe, expect, it } from "vitest";
import {
	addCard,
	app,
	insertColumns,
	installDatabaseHooks,
	mockPublishEvent,
	mockTestUser,
	pool,
	request,
	statusId,
	WORKSPACE_ID,
} from "./columns-is-done-remap.test-support.js";

installDatabaseHooks();

const base = `/api/workspaces/${WORKSPACE_ID}`;
const at = (columnId: number) => `${base}/columns/${columnId}`;

async function preview(columnId: number) {
	const res = await request(app).get(`${at(columnId)}/deletion`);
	expect(res.status).toBe(200);
	return res.body;
}

async function confirm(columnId: number, moveCardIds: number[], to?: number) {
	const { token } = await preview(columnId);
	return request(app)
		.delete(at(columnId))
		.send({ token, moveCardIds, toColumnId: to });
}

/** Live cards of a column in Board order. */
async function liveCards(columnId: number) {
	const { rows } = await pool.query(
		`SELECT id FROM cards WHERE column_id = $1 AND deleted_at IS NULL
		 ORDER BY position, id`,
		[columnId],
	);
	return rows.map((row) => row.id);
}

async function card(id: number) {
	const { rows } = await pool.query(
		`SELECT column_id, status_id, version, started_at, done_at, deleted_at
		 FROM cards WHERE id = $1`,
		[id],
	);
	return rows[0];
}

async function snapshot() {
	const cards = await pool.query(
		`SELECT id, column_id, position, version, status_id, deleted_at
		 FROM cards WHERE workspace_id = $1 ORDER BY id`,
		[WORKSPACE_ID],
	);
	const columns = await pool.query(
		"SELECT id, retired_at FROM columns WHERE workspace_id = $1 ORDER BY id",
		[WORKSPACE_ID],
	);
	const events = await pool.query(
		"SELECT count(*) FROM card_events WHERE workspace_id = $1",
		[WORKSPACE_ID],
	);
	return { cards: cards.rows, columns: columns.rows, events: events.rows };
}

/** Adds `count` Tasks in order. */
async function addCards(columnId: number, slot: string, count: number) {
	const ids: number[] = [];
	for (let n = 1; n <= count; n++) {
		ids.push(await addCard(columnId, slot, n));
	}
	return ids;
}

/** A Subtask at the given place of a column. */
async function addSubtask(
	parentId: number,
	columnId: number,
	position: number,
	slot: string,
) {
	const { rows } = await pool.query(
		`INSERT INTO cards (workspace_id, column_id, title, position, status_id, item_type, parent_id)
		 VALUES ($1, $2, 'Sub', $3, $4, 'subtask', $5) RETURNING id`,
		[WORKSPACE_ID, columnId, position, await statusId(slot), parentId],
	);
	return rows[0].id as number;
}

const workflow = () =>
	insertColumns([
		{ title: "Backlog", position: 1000, isDone: false },
		{
			title: "Review",
			position: 2000,
			isDone: false,
			statusRole: "in_progress",
		},
		{
			title: "Doing",
			position: 3000,
			isDone: false,
			statusRole: "in_progress",
		},
		{ title: "Done", position: 4000, isDone: true },
	]);

describe.skipIf(!process.env.RUN_INTEGRATION)("column deletion", () => {
	it("moves the checked cards to the end in their order and deletes the rest", async () => {
		const [, review, doing] = await workflow();
		const cards = await addCards(review, "in_progress", 9);
		const [there] = await addCards(doing, "in_progress", 1);
		const checked = cards.slice(0, 7);
		mockPublishEvent.mockClear();

		const res = await confirm(review, [...checked].reverse(), doing);

		expect(res.status).toBe(204);
		expect(await liveCards(doing)).toEqual([there, ...checked]);
		for (const id of cards.slice(7)) {
			expect(await card(id)).toMatchObject({
				column_id: review,
				deleted_at: expect.any(Date),
			});
		}
		const { rows } = await pool.query(
			`SELECT card_id, event_type, from_column_id, to_column_id
			 FROM card_events WHERE workspace_id = $1 ORDER BY id`,
			[WORKSPACE_ID],
		);
		expect(rows.filter((row) => row.event_type === "move")).toEqual(
			checked.map((id) => ({
				card_id: id,
				event_type: "move",
				from_column_id: review,
				to_column_id: doing,
			})),
		);
		expect(rows.filter((row) => row.event_type === "delete")).toHaveLength(3);
		const types = mockPublishEvent.mock.calls.map(
			(call) => (call[1] as { type: string }).type,
		);
		expect(types).toEqual([
			...Array(7).fill("card.moved"),
			"card.deleted",
			"card.deleted",
			"column.deleted",
		]);
	});

	it.each([
		["a non-Done column", 2, "in_progress"],
		["the Done column", 3, "done"],
	] as const)("keeps Tasks and Subtasks in their order in %s", async (_name, to, slot) => {
		const columns = await workflow();
		const review = columns[1];
		const destination = columns[to];
		const [there] = await addCards(destination, slot, 1);
		const first = await addCard(review, "in_progress", 1);
		const sub = await addSubtask(first, review, 150, "in_progress");
		const last = await addCard(review, "in_progress", 2);
		expect((await preview(review)).cards).toContainEqual(
			expect.objectContaining({ id: sub, type: "subtask" }),
		);

		const res = await confirm(review, [first, sub, last], destination);

		expect(res.status).toBe(204);
		expect(await liveCards(destination)).toEqual([there, first, sub, last]);
		expect((await card(sub)).status_id).toBe(await statusId(slot));
	});

	it("keeps the status within a category and changes it across categories", async () => {
		const [backlog, review, doing] = await workflow();
		const [same] = await addCards(review, "in_progress", 1);
		const canceled = await addCard(review, "canceled", 2);
		const before = await card(same);

		expect((await confirm(review, [same, canceled], doing)).status).toBe(204);
		expect(await card(same)).toMatchObject({
			status_id: before.status_id,
			started_at: null,
			version: before.version + 1,
		});

		expect((await confirm(doing, [same, canceled], backlog)).status).toBe(204);
		expect((await card(same)).status_id).toBe(await statusId("backlog"));
		expect((await card(canceled)).status_id).toBe(await statusId("canceled"));
	});

	it("holds the WIP limit for the whole group", async () => {
		const [, review, doing] = await workflow();
		await pool.query("UPDATE columns SET wip_limit = 5 WHERE id = $1", [doing]);
		await addCards(doing, "in_progress", 3);
		const cards = await addCards(review, "in_progress", 4);
		const before = await snapshot();
		mockPublishEvent.mockClear();

		const res = await confirm(review, cards.slice(0, 3), doing);

		expect(res.status).toBe(409);
		expect(res.body).toEqual({
			error: '"Doing" holds at most 5 tasks. Nothing was changed.',
			code: "wip_limit_reached",
		});
		expect(await snapshot()).toEqual(before);
		expect(mockPublishEvent).not.toHaveBeenCalled();
		expect((await confirm(review, cards.slice(0, 2), doing)).status).toBe(204);
	});

	it("adds the destination's automatic assignee", async () => {
		const [, review, doing] = await workflow();
		await pool.query(
			"UPDATE columns SET is_signable = true, signable_assignee_id = $2 WHERE id = $1",
			[doing, mockTestUser.id],
		);
		const [moved] = await addCards(review, "in_progress", 1);

		expect((await confirm(review, [moved], doing)).status).toBe(204);
		const { rows } = await pool.query(
			"SELECT user_id FROM card_assignees WHERE card_id = $1",
			[moved],
		);
		expect(rows).toEqual([{ user_id: mockTestUser.id }]);
	});

	it("refuses to delete a Task with Subtasks left unchecked", async () => {
		const [, review, doing] = await workflow();
		const task = await addCard(review, "in_progress", 1);
		await addSubtask(task, doing, 500, "in_progress");
		const before = await snapshot();

		const shown = await preview(review);
		expect(shown.cards).toEqual([
			expect.objectContaining({ id: task, holdsSubtasks: true }),
		]);
		const res = await confirm(review, []);

		expect(res.status).toBe(409);
		expect(res.body.code).toBe("column_has_parent_tasks");
		expect(await snapshot()).toEqual(before);
		expect((await confirm(review, [task], doing)).status).toBe(204);
	});

	it("shows the new list when a card arrived, also in an empty column", async () => {
		const [, review] = await workflow();
		const { token } = await preview(review);
		const [late] = await addCards(review, "in_progress", 1);
		const before = await snapshot();

		for (const body of [{ token, moveCardIds: [] }, undefined]) {
			const res = await request(app).delete(at(review)).send(body);
			expect(res.status).toBe(409);
			expect(res.body.code).toBe("column_deletion_preview");
			expect(res.body.preview.cards.map((c: { id: number }) => c.id)).toEqual([
				late,
			]);
		}
		expect(await snapshot()).toEqual(before);
	});

	it.each([
		[
			"a card changes",
			"UPDATE cards SET version = version + 1 WHERE column_id = $1",
		],
		[
			"a destination gets a limit",
			"UPDATE columns SET wip_limit = 9 WHERE id = $1",
		],
		[
			"a destination is retired",
			"UPDATE columns SET retired_at = now() WHERE id = $1",
		],
	])("refuses an outdated token when %s", async (_name, change) => {
		const [, review, doing] = await workflow();
		const [first] = await addCards(review, "in_progress", 1);
		const { token } = await preview(review);
		await pool.query(change, [
			change.startsWith("UPDATE cards") ? review : doing,
		]);

		const res = await request(app)
			.delete(at(review))
			.send({ token, moveCardIds: [first], toColumnId: doing });

		expect(res.status).toBe(409);
		expect(res.body.preview.token).not.toBe(token);
		expect((await card(first)).column_id).toBe(review);
	});

	it("answers 409 and rolls everything back when the database refuses", async () => {
		const [, review, doing, done] = await workflow();
		await pool.query(
			"UPDATE tracker_vocabularies SET category = 'completed' WHERE id = $1",
			[await statusId("done")],
		);
		const task = await addCard(review, "in_progress", 1);
		await addSubtask(task, doing, 500, "in_progress");
		const before = await snapshot();

		const res = await confirm(review, [task], done);

		expect(res.status).toBe(409);
		expect(res.body.code).toBe("open_subtasks");
		expect(await snapshot()).toEqual(before);
	});

	it("answers 400 for a selection that does not fit the column", async () => {
		const [, review, doing] = await workflow();
		const [first] = await addCards(review, "in_progress", 1);
		const [elsewhere] = await addCards(doing, "in_progress", 1);
		for (const [moveCardIds, to] of [
			[[elsewhere], doing],
			[[first], undefined],
			[[first], review],
			[[first, first], doing],
		] as const) {
			expect((await confirm(review, [...moveCardIds], to)).status).toBe(400);
		}
		expect((await card(first)).column_id).toBe(review);
	});
});
