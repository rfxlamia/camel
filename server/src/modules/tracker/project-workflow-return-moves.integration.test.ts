// #472 (R0): many cards move in one transaction. Each destination is locked and
// read once, and positions stay right when a move has to respace a column.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/project-workflow-return-moves.integration.test.ts
import pg from "pg";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const { currentUser } = vi.hoisted(() => ({
	currentUser: { id: 0, username: "", displayName: "" },
}));

vi.mock("../../db/redis.js", () => ({
	getRedisClient: vi.fn(),
	connectRedis: vi.fn(),
}));

vi.mock("../../realtime.js", () => ({
	publishEvent: vi.fn().mockResolvedValue(undefined),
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
import {
	createSubtaskHarness,
	type Item,
	q,
} from "./subtask-harness.test-support.js";

const BASE = 3980; // Unused by the other collab-fixture suites.
const h = createSubtaskHarness(BASE, currentUser);
const run = describe.skipIf(!process.env.RUN_INTEGRATION);

/** Workspace columns, and the project's copies of them. */
let w: { backlog: number; done: number };
let s: typeof w;

beforeEach(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await h.reset();
	await q("DELETE FROM cards WHERE workspace_id = $1", [h.fx.workspaceId]);
	await q("UPDATE workspace_members SET role = 'owner' WHERE user_id = $1", [
		h.fx.member.id,
	]);
	w = {
		backlog: h.fx.columnId,
		done: await h.insertColumn("Done", { isDone: true, position: 4000 }),
	};
	await q("UPDATE columns SET status_role = 'backlog' WHERE id = $1", [
		w.backlog,
	]);
	const res = await h.post(`/tracker/projects/${h.project}/workflow`, {});
	expect(res.status).toBe(201);
	const [backlog, done] = res.body.columns.map(
		(column: { id: number }) => column.id,
	);
	s = { backlog, done };
});

afterAll(async () => {
	if (process.env.RUN_INTEGRATION) await dropCollabWorkspaces(BASE);
	await pool.end();
});

async function place(item: Item, column: number, position: number) {
	const slot = column === w.done || column === s.done ? "done" : "backlog";
	await q(
		"UPDATE cards SET column_id = $2, position = $3, status_id = $4 WHERE id = $1",
		[item.id, column, position, await h.statusId(slot)],
	);
}

async function task(column: number, position: number) {
	const item = await h.task("Task");
	await place(item, column, position);
	return item;
}

async function giveBack() {
	const { token } = (
		await h.get(`/tracker/projects/${h.project}/workflow/return`)
	).body;
	const res = await request(h.app)
		.delete(h.at(`/tracker/projects/${h.project}/workflow`))
		.send({ confirm: token });
	expect(res.status).toBe(204);
}

/** The statements that `work` sends to the database. */
async function statementsOf(work: () => Promise<unknown>) {
	const sent: string[] = [];
	const { query } = pg.Client.prototype;
	const spy = vi
		.spyOn(pg.Client.prototype, "query")
		.mockImplementation(function (this: pg.Client, ...args: any[]) {
			sent.push(typeof args[0] === "string" ? args[0] : args[0].text);
			return (query as any).apply(this, args);
		});
	try {
		await work();
	} finally {
		spy.mockRestore();
	}
	return sent;
}

/** The statement that locks every other card of a destination column. */
const SIBLING_LOCK =
	/^select "id", "position", "item_type" from "cards" .* for update$/;

const order = async (column: number) =>
	(
		await q(
			`SELECT id FROM cards WHERE column_id = $1 AND deleted_at IS NULL
			 ORDER BY position, id`,
			[column],
		)
	).map((row) => row.id);

run("moving many cards at once", () => {
	it.each([
		2, 6,
	])("locks each destination once for %i cards in each", async (count) => {
		const backlog: number[] = [];
		const done: number[] = [];
		for (let n = 1; n <= count; n++) {
			backlog.push((await task(s.backlog, n * 1024)).id);
			done.push((await task(s.done, n * 1024)).id);
		}

		const sent = await statementsOf(giveBack);

		expect(sent.filter((text) => SIBLING_LOCK.test(text))).toHaveLength(2);
		expect(await order(w.backlog)).toEqual(backlog);
		expect(await order(w.done)).toEqual(done);
	});

	it("keeps the order when a move has to respace the destination", async () => {
		// So large that one gap more rounds back to the same position: the
		// Subtask, moved after its Task, then has no room in front of it.
		const there = await h.task("There", {});
		await place(there, w.backlog, 2 ** 70);
		const parent = await h.task("Parent");
		const before = await h.subtask(parent.key);
		const after = await h.subtask(parent.key);
		await place(before, s.backlog, 1024);
		await place(parent, s.backlog, 2048);
		await place(after, s.backlog, 3072);

		await giveBack();

		const ids = [there.id, before.id, parent.id, after.id];
		expect(await order(w.backlog)).toEqual(ids);
		// The last one is placed from the positions the respace wrote.
		const positions = await Promise.all(
			ids.map(async (id) => (await h.stored(id)).position),
		);
		expect(positions).toEqual([1024, 1536, 2048, 3072]);
	});
});
