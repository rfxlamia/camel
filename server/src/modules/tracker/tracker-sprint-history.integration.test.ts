// #409: the history of an ended sprint, and that nothing later changes it.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-sprint-history.integration.test.ts

import request from "supertest";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { deleteColumnAndCards } from "../../lib/delete-column.test-support.js";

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
import {
	createSubtaskHarness,
	type Item,
	q,
} from "./subtask-harness.test-support.js";

const BASE = 2670;
const h = createSubtaskHarness(BASE, currentUser);
const PLAIN = { id: BASE * 10 + 5, username: "historian", displayName: "Pia" };
const DATES = { startDate: "2026-01-01", endDate: "2099-01-01" };

let sprint: number;
let next: number;
let doing: number;
let done: number;

const ok = async (sending: Promise<request.Response>) => {
	const res = await sending;
	expect(res.body.error).toBeUndefined();
	expect(res.status).toBeLessThan(300);
	return res.body;
};
const plan = async () =>
	(await ok(h.post(`/tracker/projects/${h.project}/sprints`, DATES)))
		.id as number;
const act = (id: number, action: string, body: object) =>
	ok(h.post(`/tracker/sprints/${id}/${action}`, body));
const taskIn = (sprintId: number, title: string): Promise<Item> =>
	h.task(title, { projectId: h.project, sprintId });
const place = async (item: Item, sprintId: number | null) =>
	ok(
		h.patch(`/work-items/${item.key}/sprint`, {
			version: (await h.stored(item.id)).version,
			sprintId,
		}),
	);
const move = (item: Item, toColumnId: number) =>
	ok(h.post(`/cards/${item.id}/move`, { toColumnId, index: 0 }));
const rename = (item: Item, title: string) =>
	ok(h.patch(`/cards/${item.id}`, { title }));
const remove = async (path: string, body?: object) => {
	const res = await request(h.app).delete(h.at(path)).send(body);
	expect(res.status).toBe(204);
};
const history = (id = sprint) => h.get(`/tracker/sprints/${id}/history`);

beforeEach(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await h.reset();
	await q("UPDATE tracker_projects SET sprints_enabled = true WHERE id = $1", [
		h.project,
	]);
	await q(
		`INSERT INTO users (id, username, display_name, password_hash)
		 VALUES ($1, $2, $3, 'hashed') ON CONFLICT (id) DO NOTHING`,
		[PLAIN.id, PLAIN.username, PLAIN.displayName],
	);
	await q(
		`INSERT INTO workspace_members (workspace_id, user_id, role)
		 VALUES ($1, $2, 'member') ON CONFLICT (workspace_id, user_id) DO NOTHING`,
		[BASE, PLAIN.id],
	);
	doing = await h.insertColumn("Doing");
	done = await h.insertColumn("Done", {
		role: "todo",
		isDone: true,
		position: 3000,
	});
	sprint = await plan();
	next = await plan();
	mockPublishEvent.mockReset().mockResolvedValue(undefined);
});

afterAll(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await dropCollabWorkspaces(BASE);
	await q("DELETE FROM users WHERE id = $1", [PLAIN.id]);
	await pool.end();
});

describe.skipIf(!process.env.RUN_INTEGRATION)("the history of a sprint", () => {
	it("lists each Task once, with its origin and outcome (S5.1)", async () => {
		const names = ["Done", "Canceled", "Open", "Moved", "Out", "Back"];
		const at: Record<string, Item> = {};
		for (const name of names) at[name] = await taskIn(sprint, name);
		at.Deleted = await taskIn(sprint, "Deleted");
		at.Dropped = await taskIn(sprint, "Dropped");
		at.Elsewhere = await taskIn(sprint, "Elsewhere");
		await act(sprint, "start", { version: 1 });
		at.Late = await taskIn(sprint, "Late");
		at.Brief = await taskIn(sprint, "Brief");

		await move(at.Done, done);
		await move(at.Canceled, done);
		await h.setSlot(at.Canceled.id, "canceled");
		await place(at.Out, null);
		await rename(at.Out, "Renamed after it left");
		await place(at.Back, null);
		await place(at.Back, sprint);
		await place(at.Brief, null);
		await move(at.Late, done);
		await remove(`/cards/${at.Deleted.id}`);
		await move(at.Dropped, doing);
		expect(
			(await deleteColumnAndCards(h.app, h.at(`/columns/${doing}`))).status,
		).toBe(204);
		await ok(
			h.confirmedPatch(`/cards/${at.Elsewhere.id}`, { projectId: null }),
		);
		await rename(at.Open, "Open, renamed");
		await act(sprint, "end", {
			version: 2,
			moveTo: null,
			tasks: [{ id: at.Moved.id, moveTo: next }],
		});

		const res = await history();
		expect(res.status).toBe(200);
		const row = (
			item: Item,
			fromStart: boolean,
			outcome: string,
			more: object = {},
		) => ({
			id: item.id,
			key: item.key,
			title: item.title,
			fromStart,
			outcome,
			destination: null,
			estimate: null,
			...more,
		});
		expect(res.body).toEqual({
			tasks: [
				row(at.Done, true, "completed"),
				row(at.Canceled, true, "canceled"),
				row(at.Open, true, "moved_on", { title: "Open, renamed" }),
				row(at.Moved, true, "moved_on", { destination: "Sprint 2" }),
				row(at.Out, true, "removed"),
				row(at.Back, true, "moved_on"),
				row(at.Deleted, true, "removed"),
				row(at.Dropped, true, "removed"),
				row(at.Elsewhere, true, "removed"),
				row(at.Late, false, "completed"),
				row(at.Brief, false, "removed"),
			],
			estimate: null,
		});
	});

	it("never changes afterwards (S5.2, S4.9)", async () => {
		const [a, b, c, d, e] = [
			await taskIn(sprint, "Reopened"),
			await taskIn(sprint, "Given away"),
			await taskIn(sprint, "Deleted"),
			await taskIn(sprint, "In a column"),
			await taskIn(sprint, "Moved on"),
		];
		await act(sprint, "start", { version: 1 });
		for (const task of [a, b, c]) await move(task, done);
		await move(d, doing);
		await act(sprint, "end", { version: 2, moveTo: next });
		const before = (await history()).body;
		const ended = async () =>
			(
				await h.get(`/tracker/projects/${h.project}/sprints`)
			).body.sprints.filter((s: { state: string }) => s.state === "ended");
		const sprints = await ended();
		expect(before.tasks).toHaveLength(5);
		expect(sprints).toHaveLength(1);

		for (const task of [a, b, c, d, e]) await rename(task, "Changed");
		await move(a, doing);
		await ok(
			h.confirmedPatch(`/cards/${b.id}`, {
				projectId: await h.insertProject("Other"),
			}),
		);
		await remove(`/cards/${c.id}`);
		expect(
			(await deleteColumnAndCards(h.app, h.at(`/columns/${doing}`))).status,
		).toBe(204);
		await ok(
			h.patch(`/tracker/sprints/${next}`, { version: 1, name: "Renamed" }),
		);
		await remove(`/tracker/sprints/${next}`, { version: 2 });
		await q("UPDATE workspaces SET name = 'Zebra Yard' WHERE id = $1", [BASE]);
		expect((await h.item(e.key)).key).toMatch(/^ZY-/);

		expect((await history()).body).toEqual(before);
		expect(await ended()).toEqual(sprints);

		// Restore, conversion and purge do not exist yet (#556, #557, #559).
		await q("UPDATE cards SET deleted_at = NULL WHERE id = $1", [c.id]);
		await q(
			`BEGIN;
			 ALTER TABLE cards DISABLE TRIGGER cards_check_subtask;
			 ALTER TABLE cards DISABLE TRIGGER cards_check_epic;
			 UPDATE cards SET item_type = 'subtask', parent_id = ${d.id}, project_id = NULL,
			   epic_id = NULL, phase_id = NULL, sprint_id = NULL, sprint_position = NULL
			 WHERE id = ${a.id};
			 SET CONSTRAINTS ALL IMMEDIATE;
			 ALTER TABLE cards ENABLE TRIGGER cards_check_epic;
			 ALTER TABLE cards ENABLE TRIGGER cards_check_subtask;
			 COMMIT`,
		);
		expect(
			await q("SELECT item_type FROM cards WHERE id = $1", [a.id]),
		).toEqual([{ item_type: "subtask" }]);
		await q("DELETE FROM cards WHERE id = $1", [c.id]);
		expect((await history()).body).toEqual(before);
		expect(await ended()).toEqual(sprints);
	});

	it("is readable by any member, also while planning is off (S1.10, S8.2)", async () => {
		await taskIn(sprint, "Task");
		await act(sprint, "start", { version: 1 });
		await act(sprint, "end", { version: 2, moveTo: next });
		await q(
			"UPDATE tracker_projects SET sprints_enabled = false WHERE id = $1",
			[h.project],
		);
		Object.assign(currentUser, PLAIN);
		expect((await history()).body.tasks).toHaveLength(1);
	});

	it("exists only for an ended sprint of a live project here", async () => {
		const status = async (id?: number) => (await history(id)).status;
		expect(await status()).toBe(404);
		await act(sprint, "start", { version: 1 });
		expect(await status()).toBe(404);
		await act(sprint, "end", { version: 2, moveTo: null });
		expect((await history()).body).toEqual({ tasks: [], estimate: null });
		expect(await status(2_000_000_000)).toBe(404);
		expect((await h.get("/tracker/sprints/x/history")).status).toBe(400);

		const foreign = await h.insertProject("Theirs", h.fx.foreignWorkspaceId);
		const [other] = await q(
			`INSERT INTO tracker_sprints
				(project_id, number, name, start_date, end_date, started_at, ended_at)
			 VALUES ($1, 1, 'Theirs', '2026-01-01', '2026-01-02', now(), now())
			 RETURNING id`,
			[foreign],
		);
		expect(await status(other.id)).toBe(404);
		await remove(`/tracker/projects/${h.project}`);
		expect(await status()).toBe(404);
	});
});
