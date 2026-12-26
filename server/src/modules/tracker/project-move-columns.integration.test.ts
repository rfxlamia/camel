// #472 (R10, R0): a change of project between different workflows asks where
// each source column goes, and moves the whole group in one transaction.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/project-move-columns.integration.test.ts
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const { currentUser, mockPublishEvent } = vi.hoisted(() => ({
	currentUser: { id: 0, username: "", displayName: "" },
	mockPublishEvent: vi.fn(),
}));

vi.mock("../../db/redis.js", () => ({
	getRedisClient: vi.fn(),
	connectRedis: vi.fn(),
}));

vi.mock("../../realtime.js", () => ({
	publishEvent: mockPublishEvent,
	clearPresence: vi.fn().mockResolvedValue(undefined),
	heartbeat: vi.fn(),
	onlineUsers: vi.fn().mockResolvedValue([]),
	sseHandler: vi.fn(),
	createRealtimeHub: vi.fn(),
	initRealtime: vi.fn(),
	workspaceEventChannel: vi.fn(),
	workspacePresenceKey: vi.fn(),
	workspacePresencePattern: vi.fn(),
}));

vi.mock("../../auth.js", async (importOriginal) => {
	const actual = await importOriginal<typeof import("../../auth.js")>();
	return {
		...actual,
		requireAuth: (req: any, _res: any, next: any) => {
			req.user = { ...currentUser };
			next();
		},
	};
});

import {
	dropCollabWorkspaces,
	insertCard,
} from "../../db/collab-fixture.test-support.js";
import { pool } from "../../db/pool.js";
import { insertProjectColumns } from "../../lib/project-workflow.test-support.js";
import {
	createSubtaskHarness,
	type Item,
	q,
} from "./subtask-harness.test-support.js";

const BASE = 3310; // Unused by the other collab-fixture suites.
const h = createSubtaskHarness(BASE, currentUser);
const run = describe.skipIf(!process.env.RUN_INTEGRATION);

/** `h.project` inherits; `support` has its own columns. */
let support: number;
let w: { backlog: number; doing: number; review: number; done: number };
let s: { inbox: number; working: number; done: number };
let workspace: number;

beforeEach(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await h.reset();
	workspace = h.fx.workspaceId;
	await q("DELETE FROM cards WHERE workspace_id = $1", [workspace]);
	w = {
		backlog: h.fx.columnId,
		doing: await h.insertColumn("Doing", { position: 2000 }),
		review: await h.insertColumn("Review", { position: 3000 }),
		done: await h.insertColumn("Done", { isDone: true, position: 4000 }),
	};
	await q("UPDATE columns SET status_role = 'backlog' WHERE id = $1", [
		w.backlog,
	]);
	support = await h.insertProject("Support");
	const [inbox, working, done] = await insertProjectColumns(
		workspace,
		support,
		[
			{ title: "Inbox", role: "backlog" },
			{ title: "Working" },
			{ title: "Solved", isDone: true },
		],
	);
	s = { inbox, working, done };
	mockPublishEvent.mockReset().mockResolvedValue(undefined);
});

afterAll(async () => {
	if (process.env.RUN_INTEGRATION) await dropCollabWorkspaces(BASE);
	await pool.end();
});

const slotOfColumn = (column: number) => {
	if (column === w.done || column === s.done) return "done";
	if (column === w.backlog || column === s.inbox) return "backlog";
	return "in_progress";
};

/** Stores the card in the column with the column's status. */
async function place(item: Item, column: number) {
	await q("UPDATE cards SET column_id = $2, status_id = $3 WHERE id = $1", [
		item.id,
		column,
		await h.statusId(slotOfColumn(column)),
	]);
}

async function task(column: number, title = "Task", body?: object) {
	const item = await h.task(title, body);
	await place(item, column);
	return item;
}

async function subtask(parent: Item, column: number, title = "Subtask") {
	const item = await h.subtask(parent.key, title);
	await place(item, column);
	return item;
}

/** A keyed Task without a project, in the column. */
async function loose(column: number | null, keyNo = 9100) {
	const id = await insertCard(workspace, column, "Loose");
	await q("UPDATE cards SET key_number = $2, status_id = $3 WHERE id = $1", [
		id,
		keyNo,
		await h.statusId(column === null ? "backlog" : slotOfColumn(column)),
	]);
	return h.item(`CW-${keyNo}`);
}

const card = (item: Item, body: object) => h.patch(`/cards/${item.id}`, body);

/** Asks first, then sends the token with `more`; returns both answers. */
async function confirmed(
	send: (body: object) => ReturnType<typeof h.patch>,
	body: object,
	more: object = {},
) {
	const asked = await send(body);
	expect(asked.body).toMatchObject({ code: "project_move" });
	expect(asked.status).toBe(409);
	const sent = await send({
		...body,
		confirmMove: asked.body.move.token,
		...more,
	});
	return { asked: asked.body.move, sent };
}

/** Expects this answer, with nothing stored or published. */
async function keeps(
	send: () => ReturnType<typeof h.patch>,
	status: number,
	body: object,
) {
	const links = () =>
		q(
			`SELECT d.* FROM tracker_dependencies AS d
		 JOIN cards AS c ON c.id = d.predecessor_id WHERE c.workspace_id = $1`,
			[workspace],
		);
	const before = [await h.snapshot(), await links()];
	mockPublishEvent.mockClear();
	const res = await send();
	expect(res.body).toMatchObject(body);
	expect(res.status).toBe(status);
	expect([await h.snapshot(), await links()]).toEqual(before);
	expect(mockPublishEvent).not.toHaveBeenCalled();
	return res;
}

const columnOf = async (item: Item) => (await h.stored(item.id)).column_id;
const orderIn = async (column: number) =>
	(
		await q(
			`SELECT id FROM cards WHERE column_id = $1 AND deleted_at IS NULL
		 ORDER BY position, id`,
			[column],
		)
	).map((row) => row.id);
const published = () =>
	mockPublishEvent.mock.calls.map(([, event]) => event.type);

run("the preview of a move between workflows (AC1)", () => {
	it("lists the destinations and one row per source column", async () => {
		const parent = await task(w.review);
		const child = await subtask(parent, w.doing);
		const gone = await h.insertProject("Gone");
		await q("UPDATE tracker_projects SET deleted_at = now() WHERE id = $1", [
			gone,
		]);

		const res = await keeps(() => card(parent, { projectId: support }), 409, {
			code: "project_move",
		});
		// The status names are what the dialog announces a change with.
		expect(res.body.move.columns).toMatchObject({
			destinations: [
				{ id: s.inbox, title: "Inbox", status: "Backlog" },
				{ id: s.working, title: "Working", status: "In Progress" },
				{ id: s.done, title: "Solved", status: "Done" },
			],
			rows: [
				{
					from: { id: w.doing, status: "In Progress" },
					cards: 1,
					suggested: s.working,
				},
				{
					from: { id: w.review, status: "In Progress" },
					cards: 1,
					suggested: s.working,
				},
			],
		});
		expect(res.body.move.projects.map((p: { id: number }) => p.id)).toEqual([
			h.project,
			support,
		]);
		expect(res.body.move.columns.items.map((i: Item) => i.id)).toEqual(
			[parent.id, child.id].sort((a, b) => a - b),
		);
	});

	it("leaves a row open when several columns or none fit", async () => {
		const todo = await h.insertColumn("To Do", {
			role: "todo",
			position: 1500,
		});
		const inherited = await task(todo);
		const none = await keeps(
			() => card(inherited, { projectId: support }),
			409,
			{ code: "project_move" },
		);
		expect(none.body.move.columns.rows[0].suggested).toBeNull();

		const owned = await h.task("Owned", { projectId: support });
		const several = await keeps(
			() => card(owned, { projectId: h.project }),
			409,
			{ code: "project_move" },
		);
		expect(several.body.move.columns.rows).toMatchObject([
			{ from: { id: s.inbox }, suggested: w.backlog },
		]);
		await place(owned, s.working);
		const two = await card(owned, { projectId: h.project });
		expect(two.body.move.columns.rows[0].suggested).toBeNull();
	});

	it("asks the same way for a Task without a column of its own", async () => {
		const parent = await h.unplacedTask();
		await subtask(parent, w.review);
		const res = await keeps(
			() => h.patch(`/work-items/${parent.key}`, { projectId: support }),
			409,
			{ code: "project_move" },
		);
		expect(res.body.move.columns.rows).toMatchObject([
			{ from: { id: w.review }, cards: 1, suggested: s.working },
		]);
	});
});

run("applying a move between workflows (AC2)", () => {
	it("asks again when a Subtask changed after the preview", async () => {
		const parent = await task(w.review);
		const child = await subtask(parent, w.doing);
		const asked = await card(parent, { projectId: support });
		await q("UPDATE cards SET version = version + 1 WHERE id = $1", [child.id]);

		await keeps(
			() =>
				card(parent, {
					projectId: support,
					confirmMove: asked.body.move.token,
				}),
			409,
			{ code: "project_move" },
		);
	});

	it("moves the group to the end of the destinations, in order", async () => {
		const there = await task(s.working, "There", { projectId: support });
		const parent = await task(w.review, "Parent");
		const first = await subtask(parent, w.doing, "First");
		const second = await subtask(parent, w.review, "Second");
		await q("UPDATE cards SET position = $2 WHERE id = $1", [second.id, 9999]);

		const { sent } = await confirmed((b) => card(parent, b), {
			projectId: support,
		});

		expect(sent.status).toBe(200);
		expect(sent.body).toMatchObject({ columnId: s.working });
		// Doing before Review, then each column's own order.
		expect(await orderIn(s.working)).toEqual([
			there.id,
			first.id,
			parent.id,
			second.id,
		]);
		expect(published()).toContain("card.moved");
		expect(published()).toContain("tracker.project.updated");
		const events = await h.events(parent.id);
		expect(
			events
				.map((e) => e.event_type)
				.slice(-2)
				.sort(),
		).toEqual(["move", "update"]);
	});

	it("takes the chosen column, and changes status with the category", async () => {
		const parent = await task(w.review);
		const { sent } = await confirmed(
			(b) => card(parent, b),
			{ projectId: support },
			{ moveColumns: [{ from: w.review, to: s.done }] },
		);
		expect(sent.status).toBe(200);
		expect(await h.stored(parent.id)).toMatchObject({
			column_id: s.done,
			status_id: await h.statusId("done"),
			done_at: expect.any(Date),
		});
	});

	it("keeps a canceled card canceled and unplaced work unplaced", async () => {
		const parent = await h.unplacedTask();
		const child = await subtask(parent, w.doing);
		await h.setSlot(child.id, "canceled");

		const { sent } = await confirmed(
			(b) => h.patch(`/work-items/${parent.key}`, b),
			{ projectId: support },
			{ moveColumns: [{ from: w.doing, to: s.inbox }] },
		);

		expect(sent.status).toBe(200);
		expect(await columnOf(parent)).toBeNull();
		expect(await h.stored(child.id)).toMatchObject({
			column_id: s.inbox,
			status_id: await h.statusId("canceled"),
		});
	});

	it("answers a missing or foreign choice with 400 and keeps the links", async () => {
		const blocker = await task(w.doing, "Blocker");
		const parent = await task(w.doing);
		await q(
			`INSERT INTO tracker_dependencies (predecessor_id, successor_id, project_id)
			 VALUES ($1, $2, $3)`,
			[blocker.id, parent.id, h.project],
		);
		await q("UPDATE columns SET status_role = 'todo' WHERE id = $1", [w.doing]);
		const asked = await card(parent, { projectId: support });
		const body = { projectId: support, confirmMove: asked.body.move.token };

		await keeps(() => card(parent, body), 400, {
			error: 'Choose a column for the cards of "Doing"',
		});
		for (const moveColumns of [
			[{ from: w.doing, to: w.review }],
			[{ from: w.review, to: s.inbox }],
			[
				{ from: w.doing, to: s.inbox },
				{ from: w.doing, to: s.working },
			],
		]) {
			await keeps(() => card(parent, { ...body, moveColumns }), 400, {});
		}
	});

	it("answers an outdated token with a new preview", async () => {
		const parent = await task(w.doing);
		const asked = await card(parent, { projectId: support });
		await q("UPDATE columns SET wip_limit = 9 WHERE id = $1", [s.working]);
		await keeps(
			() =>
				card(parent, {
					projectId: support,
					confirmMove: asked.body.move.token,
				}),
			409,
			{ code: "project_move" },
		);
	});

	it("holds the WIP limit for the whole group", async () => {
		await q("UPDATE columns SET wip_limit = 1 WHERE id = $1", [s.working]);
		await task(s.working, "There", { projectId: support });
		const parent = await task(w.doing);
		const asked = await card(parent, { projectId: support });
		await keeps(
			() =>
				card(parent, {
					projectId: support,
					confirmMove: asked.body.move.token,
				}),
			409,
			{ code: "wip_limit_reached" },
		);
	});

	it("adds the destination's automatic assignee", async () => {
		await q(
			`UPDATE columns SET is_signable = true, signable_assignee_id = $2
			 WHERE id = $1`,
			[s.working, h.fx.member.id],
		);
		const parent = await task(w.doing);
		await confirmed((b) => card(parent, b), { projectId: support });
		expect(
			await q("SELECT user_id FROM card_assignees WHERE card_id = $1", [
				parent.id,
			]),
		).toEqual([{ user_id: h.fx.member.id }]);
	});

	it("refuses to complete a Task over an open Subtask", async () => {
		const parent = await task(w.review);
		await subtask(parent, w.doing);
		const asked = await card(parent, { projectId: support });
		await keeps(
			() =>
				card(parent, {
					projectId: support,
					confirmMove: asked.body.move.token,
					moveColumns: [{ from: w.review, to: s.done }],
				}),
			409,
			{ code: "open_subtasks" },
		);
	});

	it("reopens a completed Task above an opening Subtask after one yes", async () => {
		const parent = await h.unplacedTask();
		const child = await subtask(parent, w.done);
		await h.setSlot(parent.id, "done");
		const send = (b: object) => h.patch(`/work-items/${parent.key}`, b);
		const asked = await send({ projectId: support });
		const body = {
			projectId: support,
			confirmMove: asked.body.move.token,
			moveColumns: [{ from: w.done, to: s.working }],
		};

		const reopen = await keeps(() => send(body), 409, {
			code: "completed_ancestors",
			ancestors: [{ id: parent.id, type: "task" }],
		});
		const reopenAncestors = reopen.body.ancestors.map(
			({ id, version }: Item) => ({ id, version }),
		);
		const sent = await send({ ...body, reopenAncestors });

		expect(sent.body).toMatchObject({ projectId: support });
		expect(sent.status).toBe(200);
		expect(await h.stored(parent.id)).toMatchObject({
			status_id: await h.statusId("in_progress"),
		});
		expect(await columnOf(child)).toBe(s.working);
	});
});

run("the same workflow and joining a project (AC3)", () => {
	it("asks between two projects whose own columns look alike", async () => {
		const twin = await h.insertProject("Twin");
		const [, working] = await insertProjectColumns(workspace, twin, [
			{ title: "Inbox", role: "backlog" },
			{ title: "Working" },
			{ title: "Solved", isDone: true },
		]);
		const item = await task(s.working, "Task", { projectId: support });

		const { asked, sent } = await confirmed((b) => card(item, b), {
			projectId: twin,
		});

		expect(asked.columns.rows).toMatchObject([
			{ from: { id: s.working }, suggested: working },
		]);
		expect(sent.status).toBe(200);
		expect(await columnOf(item)).toBe(working);
	});

	it("moves a Task out of its own columns to no project", async () => {
		const item = await task(s.working, "Task", { projectId: support });

		const { asked, sent } = await confirmed(
			(b) => card(item, b),
			{ projectId: null },
			{ moveColumns: [{ from: s.working, to: w.review }] },
		);

		expect(asked.columns.destinations.map((c: { id: number }) => c.id)).toEqual(
			[w.backlog, w.doing, w.review, w.done],
		);
		expect(sent.status).toBe(200);
		expect(await h.stored(item.id)).toMatchObject({
			project_id: null,
			column_id: w.review,
		});
	});

	it("keeps the column between two projects on the workspace's columns", async () => {
		const release = await h.insertProject("Release");
		const parent = await task(w.review);
		const { asked, sent } = await confirmed((b) => card(parent, b), {
			projectId: release,
		});
		expect(asked.columns).toBeUndefined();
		expect(sent.status).toBe(200);
		expect(await columnOf(parent)).toBe(w.review);
	});

	it("joins without a question when every column has one match", async () => {
		const item = await loose(w.doing);
		const res = await card(item, { projectId: support });
		expect(res.status).toBe(200);
		expect(await columnOf(item)).toBe(s.working);
		expect(published()).toContain("card.moved");
	});

	it("asks when a column has no match, and needs the token", async () => {
		await q("UPDATE columns SET status_role = 'todo' WHERE id = $1", [w.doing]);
		const item = await loose(w.doing);
		const choices = [{ from: w.doing, to: s.working }];
		await keeps(
			() => card(item, { projectId: support, moveColumns: choices }),
			409,
			{ code: "project_move", move: { from: null } },
		);
		const { sent } = await confirmed(
			(b) => card(item, b),
			{ projectId: support },
			{ moveColumns: choices },
		);
		expect(sent.status).toBe(200);
		expect(await columnOf(item)).toBe(s.working);
	});

	it("asks before a choice that differs from the preset", async () => {
		const item = await loose(w.doing);
		await keeps(
			() =>
				card(item, {
					projectId: support,
					moveColumns: [{ from: w.doing, to: s.done }],
				}),
			409,
			{ code: "project_move" },
		);
	});

	it("leaves a card of an agent board where it is", async () => {
		const [board] = await q(
			`INSERT INTO agent_boards (workspace_id, user_id, original_intent)
			 VALUES ($1, $2, 'Report') RETURNING id`,
			[workspace, h.fx.member.id],
		);
		const [column] = await q(
			`INSERT INTO columns (title, position, workspace_id, board_id)
			 VALUES ('Queue', 1, $1, $2) RETURNING id`,
			[workspace, board.id],
		);
		// No work-item route reads an agent-board card.
		const id = await insertCard(workspace, column.id, "Agent card");
		// The card API answers 404 for it; the write stands.
		await h.patch(`/cards/${id}`, { projectId: support });
		expect(await h.stored(id)).toMatchObject({
			project_id: support,
			column_id: column.id,
		});
	});

	it("moves a card off a retired column", async () => {
		const item = await loose(w.doing);
		await q("UPDATE columns SET retired_at = now() WHERE id = $1", [w.doing]);
		const res = await card(item, { projectId: h.project });
		expect(res.status).toBe(200);
		// The only other In Progress column.
		expect(await columnOf(item)).toBe(w.review);
	});
});
