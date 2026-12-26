// #472 (AC4, R0): an Epic move between different workflows moves every Task and
// Subtask by the row of its source column, in one transaction.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/epic-move-columns.integration.test.ts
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

import { dropCollabWorkspaces } from "../../db/collab-fixture.test-support.js";
import { pool } from "../../db/pool.js";
import { insertProjectColumns } from "../../lib/project-workflow.test-support.js";
import {
	createSubtaskHarness,
	type Item,
	q,
} from "./subtask-harness.test-support.js";

const BASE = 3320; // Unused by the other collab-fixture suites.
const h = createSubtaskHarness(BASE, currentUser);
const run = describe.skipIf(!process.env.RUN_INTEGRATION);

/** `h.project` inherits; `support` has its own columns. */
let support: number;
let w: { backlog: number; doing: number; review: number; done: number };
let s: { inbox: number; working: number; done: number };
let epic: { id: number; key: string; version: number };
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
	epic = await h.epic();
	mockPublishEvent.mockReset().mockResolvedValue(undefined);
});

afterAll(async () => {
	if (process.env.RUN_INTEGRATION) await dropCollabWorkspaces(BASE);
	await pool.end();
});

const slotOfColumn = (column: number) => {
	if (column === w.done || column === s.done) return "done";
	return column === w.backlog ? "backlog" : "in_progress";
};

async function place(item: Item, column: number) {
	await q("UPDATE cards SET column_id = $2, status_id = $3 WHERE id = $1", [
		item.id,
		column,
		await h.statusId(slotOfColumn(column)),
	]);
}

async function task(column: number, title = "Task") {
	const item = await h.task(title, { projectId: h.project, epicId: epic.id });
	await place(item, column);
	return item;
}

async function subtask(parent: Item, column: number, title = "Subtask") {
	const item = await h.subtask(parent.key, title);
	await place(item, column);
	return item;
}

const patch = (body: object = {}) =>
	h.patch(`/tracker/epics/${epic.id}`, {
		version: epic.version,
		projectId: support,
		...body,
	});

/** Asks, then sends the token of the answer with `more`. */
async function confirmed(more: object = {}, body: object = {}) {
	const asked = await patch(body);
	expect(asked.body).toMatchObject({ code: "project_move" });
	const token = asked.body.move.token;
	return {
		asked: asked.body.move,
		sent: await patch({ ...body, confirmMove: token, ...more }),
		token,
	};
}

/** Expects this answer, with nothing stored or published. */
async function keeps(
	send: () => ReturnType<typeof h.patch>,
	status: number,
	body: object,
) {
	const before = await h.snapshot();
	mockPublishEvent.mockClear();
	const res = await send();
	expect(res.body).toMatchObject(body);
	expect(res.status).toBe(status);
	expect(await h.snapshot()).toEqual(before);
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

run("an Epic move between workflows (AC4)", () => {
	it("has one row per source column of all Tasks and Subtasks", async () => {
		const first = await task(w.doing, "First");
		await task(w.doing, "Second");
		await subtask(first, w.review);

		const res = await keeps(() => patch(), 409, { code: "project_move" });

		expect(res.body.move.columns.rows).toMatchObject([
			{ from: { id: w.doing }, cards: 2, suggested: s.working },
			{ from: { id: w.review }, cards: 1, suggested: s.working },
		]);
		expect(res.body.move.projects.map((p: { id: number }) => p.id)).toContain(
			support,
		);
	});

	it("moves every card to the row's destination, in order", async () => {
		const first = await task(w.doing, "First");
		const second = await task(w.doing, "Second");
		const child = await subtask(first, w.review);

		const { sent } = await confirmed({
			moveColumns: [{ from: w.review, to: s.inbox }],
		});

		expect(sent.status).toBe(200);
		expect(await orderIn(s.working)).toEqual([first.id, second.id]);
		expect(await columnOf(child)).toBe(s.inbox);
		const types = mockPublishEvent.mock.calls.map(([, e]) => e.type);
		expect(types).toContain("card.moved");
		expect(types).toContain("tracker.project.updated");
	});

	it("asks no column between two projects on the workspace's columns", async () => {
		const release = await h.insertProject("Release");
		const item = await task(w.review);
		const { asked, sent } = await confirmed({}, { projectId: release });
		expect(asked.columns).toBeUndefined();
		expect(sent.status).toBe(200);
		expect(await columnOf(item)).toBe(w.review);
	});

	it("writes nothing for a missing or foreign choice or an old token", async () => {
		await task(w.doing);
		await q("UPDATE columns SET status_role = 'todo' WHERE id = $1", [w.doing]);
		const token = (await patch()).body.move.token;

		await keeps(() => patch({ confirmMove: token }), 400, {
			error: 'Choose a column for the cards of "Doing"',
		});
		await keeps(
			() =>
				patch({
					confirmMove: token,
					moveColumns: [{ from: w.doing, to: w.review }],
				}),
			400,
			{},
		);
		await q("UPDATE columns SET wip_limit = 7 WHERE id = $1", [s.working]);
		await keeps(() => patch({ confirmMove: token }), 409, {
			code: "project_move",
		});
	});

	it("rolls the Epic and every Task back on a WIP or Subtask refusal", async () => {
		const first = await task(w.doing);
		await subtask(first, w.review);
		await task(w.doing, "Second");
		const token = (await patch()).body.move.token;

		await keeps(
			() =>
				patch({
					confirmMove: token,
					moveColumns: [{ from: w.doing, to: s.done }],
				}),
			409,
			{ code: "open_subtasks" },
		);
		await q("UPDATE columns SET wip_limit = 1 WHERE id = $1", [s.working]);
		const next = (await patch()).body.move.token;
		await keeps(() => patch({ confirmMove: next }), 409, {
			code: "wip_limit_reached",
		});
	});

	it("reopens a Done Epic and several Done Tasks after one yes", async () => {
		// Unplaced Tasks, so only their Subtasks move and open.
		for (const keyNo of [9001, 9002, 9003]) {
			const parent = await h.unplacedTask("Parent", keyNo);
			await q("UPDATE cards SET epic_id = $2 WHERE id = $1", [
				parent.id,
				epic.id,
			]);
			await subtask(parent, w.done);
			await h.setSlot(parent.id, "done");
		}
		await h.setSlot(epic.id, "done");
		const token = (await patch()).body.move.token;
		const body = {
			confirmMove: token,
			moveColumns: [{ from: w.done, to: s.working }],
		};

		const reopen = await keeps(() => patch(body), 409, {
			code: "completed_ancestors",
		});
		expect(reopen.body.ancestors).toHaveLength(4);
		const reopenAncestors = reopen.body.ancestors.map(
			({ id, version }: { id: number; version: number }) => ({ id, version }),
		);
		const sent = await patch({ ...body, reopenAncestors });

		expect(sent.status).toBe(200);
		const [stored] = await q("SELECT version FROM cards WHERE id = $1", [
			epic.id,
		]);
		expect(sent.body).toMatchObject({
			state: "in_progress",
			version: stored.version,
		});
	});

	it("goes on when an earlier yes to reopening has nothing left to open", async () => {
		await task(w.doing);
		const { sent } = await confirmed({
			reopenAncestors: [{ id: epic.id, version: 99 }],
		});
		expect(sent.status).toBe(200);
	});
});
