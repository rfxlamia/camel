// #472 (AC6, R0): deleting a customized project moves its cards to workspace
// columns, one per source column, and retires its own columns.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/project-delete-columns.integration.test.ts
import request from "supertest";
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

const BASE = 3330; // Unused by the other collab-fixture suites.
const h = createSubtaskHarness(BASE, currentUser);
const run = describe.skipIf(!process.env.RUN_INTEGRATION);

/** `h.project` has its own columns and is the one to delete. */
let w: { backlog: number; doing: number; done: number };
let s: { inbox: number; working: number; review: number; done: number };
let workspace: number;

beforeEach(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await h.reset();
	workspace = h.fx.workspaceId;
	await q("DELETE FROM cards WHERE workspace_id = $1", [workspace]);
	await q("UPDATE workspace_members SET role = 'owner' WHERE user_id = $1", [
		h.fx.member.id,
	]);
	w = {
		backlog: h.fx.columnId,
		doing: await h.insertColumn("Doing", { position: 2000 }),
		done: await h.insertColumn("Done", { isDone: true, position: 4000 }),
	};
	await q("UPDATE columns SET status_role = 'backlog' WHERE id = $1", [
		w.backlog,
	]);
	const [inbox, working, review, done] = await insertProjectColumns(
		workspace,
		h.project,
		[
			{ title: "Inbox", role: "backlog" },
			{ title: "Working" },
			{ title: "Review" },
			{ title: "Solved", isDone: true },
		],
	);
	s = { inbox, working, review, done };
	mockPublishEvent.mockReset().mockResolvedValue(undefined);
});

afterAll(async () => {
	if (process.env.RUN_INTEGRATION) await dropCollabWorkspaces(BASE);
	await pool.end();
});

const slotOfColumn = (column: number) => {
	if (column === s.done || column === w.done) return "done";
	return column === s.inbox ? "backlog" : "in_progress";
};

async function place(item: Item, column: number) {
	await q("UPDATE cards SET column_id = $2, status_id = $3 WHERE id = $1", [
		item.id,
		column,
		await h.statusId(slotOfColumn(column)),
	]);
}

async function task(column: number, title = "Task") {
	const item = await h.task(title);
	await place(item, column);
	return item;
}

async function subtask(parent: Item, column: number) {
	const item = await h.subtask(parent.key);
	await place(item, column);
	return item;
}

const path = () => h.at(`/tracker/projects/${h.project}`);
const remove = (body?: object) => {
	const call = request(h.app).delete(path());
	return body ? call.send(body) : call;
};
const preview = async () => {
	const res = await h.get(`/tracker/projects/${h.project}/deletion`);
	expect(res.status).toBe(200);
	return res.body;
};

const projectState = async () =>
	(
		await q("SELECT deleted_at FROM tracker_projects WHERE id = $1", [
			h.project,
		])
	)[0].deleted_at;

/** Expects this answer, with nothing stored or published. */
async function keeps(
	send: () => PromiseLike<request.Response>,
	status: number,
	body: object,
) {
	const before = [await h.snapshot(), await projectState()];
	mockPublishEvent.mockClear();
	const res = await send();
	expect(res.body).toMatchObject(body);
	expect(res.status).toBe(status);
	expect([await h.snapshot(), await projectState()]).toEqual(before);
	expect(mockPublishEvent).not.toHaveBeenCalled();
	return res;
}

const retired = async () =>
	q(
		`SELECT id FROM columns WHERE project_id = $1 AND retired_at IS NOT NULL
		 ORDER BY id`,
		[h.project],
	);
const stored = (item: Item) => h.stored(item.id);

run("deleting a customized project (AC6)", () => {
	it("previews one row per source column", async () => {
		const parent = await task(s.working);
		await subtask(parent, s.review);
		const loose = await h.unplacedTask();
		await subtask(loose, s.review);

		const body = await preview();

		expect(body.token).toEqual(expect.any(String));
		expect(body.columns.rows).toMatchObject([
			{ from: { id: s.working }, cards: 1, suggested: w.doing },
			{ from: { id: s.review }, cards: 2, suggested: w.doing },
		]);
		expect(body.columns.destinations.map((c: { id: number }) => c.id)).toEqual([
			w.backlog,
			w.doing,
			w.done,
		]);
	});

	it("moves the cards, releases them and retires the columns", async () => {
		const parent = await task(s.working, "Parent");
		const second = await task(s.review, "Second");
		const gone = await task(s.review, "Gone");
		await q("UPDATE cards SET deleted_at = now() WHERE id = $1", [gone.id]);
		const loose = await h.unplacedTask();
		const child = await subtask(loose, s.inbox);
		const { token } = await preview();

		const res = await remove({ confirm: token });

		expect(res.status).toBe(204);
		expect(await stored(parent)).toMatchObject({
			column_id: w.doing,
			project_id: null,
		});
		expect((await stored(second)).column_id).toBe(w.doing);
		expect((await stored(second)).position).toBeGreaterThan(
			(await stored(parent)).position,
		);
		expect((await stored(child)).column_id).toBe(w.backlog);
		expect((await stored(gone)).column_id).toBe(s.review);
		expect(await retired()).toHaveLength(4);
		expect(await projectState()).not.toBeNull();
		const types = mockPublishEvent.mock.calls.map(([, e]) => e.type);
		expect(types).toContain("card.moved");
		expect(types).toContain("tracker.project.deleted");
	});

	it("takes the chosen column and changes status with it", async () => {
		const parent = await task(s.working);
		const { token } = await preview();
		const res = await remove({
			confirm: token,
			moveColumns: [{ from: s.working, to: w.done }],
		});
		expect(res.status).toBe(204);
		expect(await stored(parent)).toMatchObject({
			column_id: w.done,
			status_id: await h.statusId("done"),
		});
	});

	it("writes nothing without the current token or every choice", async () => {
		await task(s.working);
		await q("UPDATE columns SET status_role = 'todo' WHERE id = $1", [w.doing]);
		await keeps(() => remove(), 409, { code: "project_delete" });
		const { token } = await preview();
		await keeps(() => remove({ confirm: "old" }), 409, {
			code: "project_delete",
		});
		await keeps(() => remove({ confirm: token }), 400, {
			error: 'Choose a column for the cards of "Working"',
		});
		await keeps(
			() =>
				remove({
					confirm: token,
					moveColumns: [{ from: s.working, to: s.inbox }],
				}),
			400,
			{},
		);
	});

	it("rolls back on a WIP or an open Subtask refusal", async () => {
		const parent = await task(s.working);
		await subtask(parent, s.review);
		await task(s.working, "Second");
		const { token } = await preview();
		await keeps(
			() =>
				remove({
					confirm: token,
					moveColumns: [{ from: s.working, to: w.done }],
				}),
			409,
			{ code: "open_subtasks" },
		);
		await q("UPDATE columns SET wip_limit = 1 WHERE id = $1", [w.doing]);
		const next = (await preview()).token;
		await keeps(() => remove({ confirm: next }), 409, {
			code: "wip_limit_reached",
		});
		expect(await retired()).toEqual([]);
	});

	it("reopens a completed Task after one yes", async () => {
		const loose = await h.unplacedTask();
		await subtask(loose, s.done);
		await h.setSlot(loose.id, "done");
		const { token } = await preview();
		const body = {
			confirm: token,
			moveColumns: [{ from: s.done, to: w.doing }],
		};

		const asked = await keeps(() => remove(body), 409, {
			code: "completed_ancestors",
		});
		const reopenAncestors = asked.body.ancestors.map(
			({ id, version }: { id: number; version: number }) => ({ id, version }),
		);
		const res = await remove({ ...body, reopenAncestors });

		expect(res.status).toBe(204);
		expect((await stored(loose)).status_id).toBe(
			await h.statusId("in_progress"),
		);
	});

	it("retires the columns of a project without cards, unasked", async () => {
		const res = await remove();
		expect(res.status).toBe(204);
		expect(await retired()).toHaveLength(4);
	});

	it("leaves an inheriting project as it was", async () => {
		await q("DELETE FROM columns WHERE project_id = $1", [h.project]);
		const item = await h.task("Plain");
		expect((await preview()).columns).toBeUndefined();
		const res = await remove();
		expect(res.status).toBe(204);
		expect(await stored(item)).toMatchObject({
			column_id: w.backlog,
			project_id: null,
		});
	});

	it("refuses a member without the right", async () => {
		await q("UPDATE workspace_members SET role = 'member' WHERE user_id = $1", [
			h.fx.member.id,
		]);
		await task(s.working);
		await keeps(() => remove(), 403, {});
		const res = await h.get(`/tracker/projects/${h.project}/deletion`);
		expect(res.status).toBe(403);
	});
});
