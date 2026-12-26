// #472 (AC13, R6): a customized project returns to the workspace columns after
// a preview, under the R0 rules.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/project-workflow-return.integration.test.ts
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
import { waitUntilBlockedBy } from "../../lib/activity-atomicity.test-support.js";
import {
	createSubtaskHarness,
	type Item,
	q,
} from "./subtask-harness.test-support.js";

const BASE = 3360; // Unused by the other collab-fixture suites.
const h = createSubtaskHarness(BASE, currentUser);
const run = describe.skipIf(!process.env.RUN_INTEGRATION);

/** Workspace columns, and the project's copies of them. */
let w: { backlog: number; doing: number; review: number; done: number };
let s: typeof w;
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
		review: await h.insertColumn("Review", { position: 3000 }),
		done: await h.insertColumn("Done", { isDone: true, position: 4000 }),
	};
	await q("UPDATE columns SET status_role = 'backlog' WHERE id = $1", [
		w.backlog,
	]);
	const res = await request(h.app).post(
		h.at(`/tracker/projects/${h.project}/workflow`),
	);
	expect(res.status).toBe(201);
	const [backlog, doing, review, done] = res.body.columns.map(
		(column: { id: number }) => column.id,
	);
	s = { backlog, doing, review, done };
	mockPublishEvent.mockReset().mockResolvedValue(undefined);
});

afterAll(async () => {
	if (process.env.RUN_INTEGRATION) await dropCollabWorkspaces(BASE);
	await pool.end();
});

const giveBack = (body: object = {}, project = h.project) =>
	request(h.app)
		.delete(h.at(`/tracker/projects/${project}/workflow`))
		.send(body);
const preview = async () => {
	const res = await h.get(`/tracker/projects/${h.project}/workflow/return`);
	expect(res.status).toBe(200);
	return res.body;
};
/** A choice for each column that has no preset, or another than the preset. */
const to = (from: number, column: number) => ({ from, to: column });

async function place(item: Item, column: number, slot: string) {
	await q("UPDATE cards SET column_id = $2, status_id = $3 WHERE id = $1", [
		item.id,
		column,
		await h.statusId(slot),
	]);
}

async function task(column: number, slot = "in_progress", title = "Task") {
	const item = await h.task(title);
	await place(item, column, slot);
	return item;
}

const stored = (item: { id: number }) => h.stored(item.id);
const columnOf = async (item: { id: number }) => (await stored(item)).column_id;
const live = async () =>
	(
		await q(
			`SELECT id FROM columns WHERE project_id = $1 AND retired_at IS NULL
			 ORDER BY position`,
			[h.project],
		)
	).map((row) => row.id);
const events = () =>
	q(
		`SELECT card_id, event_type, from_column_id, to_column_id, payload
		 FROM card_events WHERE workspace_id = $1 ORDER BY id`,
		[workspace],
	);

async function keeps(
	send: () => PromiseLike<request.Response>,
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

run("returning to the workspace columns (AC13)", () => {
	it("previews one row per column with cards, preselected when one fits", async () => {
		const parent = await task(s.doing);
		const sub = await h.subtask(parent.key);
		await place(sub, s.done, "done");
		await task(s.backlog, "backlog");

		const body = await preview();

		expect(body.columns.rows).toMatchObject([
			{ from: { id: s.backlog }, cards: 1, suggested: w.backlog },
			{ from: { id: s.doing }, cards: 1, suggested: null },
			{ from: { id: s.done }, cards: 1, suggested: w.done },
		]);
		expect(body.columns.destinations.map((c: { id: number }) => c.id)).toEqual([
			w.backlog,
			w.doing,
			w.review,
			w.done,
		]);
	});

	it("needs the current token, also when no card moves", async () => {
		await keeps(giveBack, 409, {
			code: "workflow_return",
			token: expect.any(String),
		});
		expect(await live()).toHaveLength(4);

		const item = await task(s.doing);
		const { token } = await preview();
		await q("UPDATE cards SET version = version + 1 WHERE id = $1", [item.id]);
		const changed = await keeps(() => giveBack({ confirm: token }), 409, {
			code: "workflow_return",
		});
		await task(s.doing, "in_progress", "Late");
		await keeps(() => giveBack({ confirm: changed.body.token }), 409, {
			code: "workflow_return",
			columns: { rows: [{ cards: 2 }] },
		});
	});

	it("refuses a token from before another return and customization", async () => {
		const { token } = await preview();
		expect((await giveBack({ confirm: token })).status).toBe(204);
		await h.post(`/tracker/projects/${h.project}/workflow`, {});
		await h.post("/columns", { title: "Waiting", projectId: h.project });

		await keeps(() => giveBack({ confirm: token }), 409, {
			code: "workflow_return",
		});
		expect(await live()).toHaveLength(5);
	});

	it("refuses a token when an empty column was added after the preview", async () => {
		await task(s.doing);
		const { token } = await preview();
		await h.post("/columns", { title: "Waiting", projectId: h.project });

		await keeps(
			() => giveBack({ confirm: token, moveColumns: [to(s.doing, w.doing)] }),
			409,
			{ code: "workflow_return" },
		);
	});

	it.each([
		["role", "UPDATE columns SET status_role = 'todo' WHERE id = $1"],
		["WIP limit", "UPDATE columns SET wip_limit = 3 WHERE id = $1"],
	])("refuses a token when a destination's %s changed, with no card to move", async (_what, change) => {
		const { token } = await preview();
		await q(change, [w.doing]);

		await keeps(() => giveBack({ confirm: token }), 409, {
			code: "workflow_return",
		});
	});

	it("refuses a missing or foreign choice", async () => {
		await task(s.doing);
		const { token } = await preview();

		await keeps(() => giveBack({ confirm: token }), 400, {
			error: 'Choose a column for the cards of "Doing"',
		});
		await keeps(
			() =>
				giveBack({
					confirm: token,
					moveColumns: [to(s.doing, w.doing), to(s.review, w.review)],
				}),
			400,
			{ error: "moveColumns must name each source column once" },
		);
		await keeps(
			() => giveBack({ confirm: token, moveColumns: [to(s.doing, s.review)] }),
			400,
			{ error: 'Choose a column for the cards of "Doing"' },
		);
	});

	it("moves the cards behind the ones there, retires the columns and inherits", async () => {
		const there = await h.task("There", {});
		await place(there, w.review, "in_progress");
		const first = await task(s.doing, "in_progress", "First");
		const second = await task(s.doing, "in_progress", "Second");
		const canceled = await task(s.doing, "canceled", "Canceled");
		const gone = await task(s.review, "in_progress", "Gone");
		await q("UPDATE cards SET deleted_at = now() WHERE id = $1", [gone.id]);
		await q(
			`UPDATE columns SET is_signable = true, signable_assignee_id = $2
			 WHERE id = $1`,
			[w.review, h.fx.member.id],
		);
		const before = await stored(first);
		const seen = (await events()).length;
		const { token } = await preview();
		mockPublishEvent.mockClear();

		const res = await giveBack({
			confirm: token,
			moveColumns: [to(s.doing, w.review)],
		});

		expect(res.status).toBe(204);
		const rows = await Promise.all(
			[there, first, second, canceled].map(stored),
		);
		expect(rows.map((row) => row.column_id)).toEqual(Array(4).fill(w.review));
		const positions = rows.map((row) => row.position);
		expect(positions).toEqual([...positions].sort((a, b) => a - b));
		expect(await stored(first)).toMatchObject({
			status_id: before.status_id,
			done_at: before.done_at,
		});
		expect((await stored(canceled)).status_id).toBe(
			await h.statusId("canceled"),
		);
		expect(
			await q("SELECT user_id FROM card_assignees WHERE card_id = $1", [
				first.id,
			]),
		).toEqual([{ user_id: h.fx.member.id }]);
		expect(await columnOf(gone)).toBe(s.review);
		expect(await live()).toEqual([]);

		const added = (await events()).slice(seen);
		expect(added.map((event) => event.card_id)).toEqual([
			first.id,
			second.id,
			canceled.id,
			null,
		]);
		expect(added[0]).toMatchObject({
			from_column_id: s.doing,
			to_column_id: w.review,
		});
		expect(added[3]).toMatchObject({
			event_type: "tracker_project_updated",
			payload: { projectId: h.project, columns: "workspace" },
		});
		expect(mockPublishEvent).toHaveBeenCalledWith(workspace, {
			type: "tracker.project.updated",
			actor: expect.objectContaining({ id: h.fx.member.id }),
		});
		const board = await h.get(`/board?projectId=${h.project}`);
		expect(board.body.columns.map((c: { id: number }) => c.id)).toEqual([
			w.backlog,
			w.doing,
			w.review,
			w.done,
		]);

		const again = await request(h.app).post(
			h.at(`/tracker/projects/${h.project}/workflow`),
		);
		expect(again.status).toBe(201);
		const fresh = await live();
		expect(fresh).toHaveLength(4);
		expect(fresh).not.toContain(s.doing);
	});

	it("changes the status and its times with the category", async () => {
		const finishing = await task(s.doing, "in_progress", "Finishing");
		const reopening = await task(s.done, "done", "Reopening");
		await q("UPDATE cards SET done_at = now() WHERE id = $1", [reopening.id]);
		const { token } = await preview();

		const res = await giveBack({
			confirm: token,
			moveColumns: [to(s.doing, w.done), to(s.done, w.doing)],
		});

		expect(res.status).toBe(204);
		expect(await stored(finishing)).toMatchObject({
			status_id: await h.statusId("done"),
			done_at: expect.any(Date),
		});
		expect(await stored(reopening)).toMatchObject({
			status_id: await h.statusId("in_progress"),
			done_at: null,
		});
	});

	it("holds the WIP limit for the whole group", async () => {
		await q("UPDATE columns SET wip_limit = 1 WHERE id = $1", [w.review]);
		await task(s.doing);
		await task(s.doing);
		const { token } = await preview();

		await keeps(
			() => giveBack({ confirm: token, moveColumns: [to(s.doing, w.review)] }),
			409,
			{ code: "wip_limit_reached" },
		);
	});

	it("refuses to complete a Task over an open Subtask", async () => {
		const parent = await task(s.doing);
		const sub = await h.subtask(parent.key);
		await place(sub, s.review, "in_progress");
		const { token } = await preview();

		await keeps(
			() =>
				giveBack({
					confirm: token,
					moveColumns: [to(s.doing, w.done), to(s.review, w.review)],
				}),
			409,
			{ code: "open_subtasks" },
		);
	});

	it("lists a completed Epic and reopens it on confirmation", async () => {
		const epic = await h.epic();
		const item = await task(s.done, "done");
		await q("UPDATE cards SET epic_id = $2 WHERE id = $1", [item.id, epic.id]);
		await h.setSlot(epic.id, "done");
		const { token } = await preview();
		const body = {
			confirm: token,
			moveColumns: [to(s.done, w.doing)],
		};

		const asked = await keeps(() => giveBack(body), 409, {
			code: "completed_ancestors",
			ancestors: [{ id: epic.id }],
		});
		const res = await giveBack({
			...body,
			reopenAncestors: asked.body.ancestors.map(
				({ id, version }: { id: number; version: number }) => ({
					id,
					version,
				}),
			),
		});

		expect(res.status).toBe(204);
		expect((await stored(epic)).status_id).not.toBe(await h.statusId("done"));
		expect(await columnOf(item)).toBe(w.doing);
	});

	it("is for Owners, Admins and the project's managers", async () => {
		await q("UPDATE workspace_members SET role = 'member' WHERE user_id = $1", [
			h.fx.member.id,
		]);
		await keeps(giveBack, 403, {});
		await keeps(
			() => h.get(`/tracker/projects/${h.project}/workflow/return`),
			403,
			{},
		);
		await keeps(() => giveBack({}, 999_999), 404, {});

		await q(
			`INSERT INTO tracker_project_managers (project_id, workspace_id, user_id)
			 VALUES ($1, $2, $3)`,
			[h.project, workspace, h.fx.member.id],
		);
		const { token } = await preview();
		expect((await giveBack({ confirm: token })).status).toBe(204);
	});

	it("refuses a project that already uses the workspace columns", async () => {
		const other = await h.insertProject("Support");

		await keeps(() => giveBack({}, other), 409, { code: "workflow_inherited" });
	});

	it("waits for a card write that is under way, then asks about that card", async () => {
		const { token } = await preview();
		const client = await pool.connect();
		try {
			await client.query("BEGIN");
			const { rows } = await client.query("SELECT pg_backend_pid() AS pid");
			// As every card write does before it writes the card.
			await client.query(
				"SELECT id FROM workspaces WHERE id = $1 FOR KEY SHARE",
				[workspace],
			);
			await client.query(
				`INSERT INTO cards (workspace_id, column_id, title, position,
					project_id, status_id, key_number)
				 VALUES ($1, $2, 'Arriving', 1024, $3, $4, 9001)`,
				[workspace, s.backlog, h.project, await h.statusId("backlog")],
			);
			const pending = giveBack({ confirm: token }).then((res) => res);
			await waitUntilBlockedBy(rows[0].pid);
			await client.query("COMMIT");

			const refused = await pending;
			expect(refused.status).toBe(409);
			expect(refused.body).toMatchObject({
				code: "workflow_return",
				columns: { rows: [{ cards: 1 }] },
			});
			expect((await giveBack({ confirm: refused.body.token })).status).toBe(
				204,
			);
		} finally {
			await client.query("ROLLBACK").catch(() => undefined);
			client.release();
		}
		const [arrived] = await q(
			"SELECT column_id FROM cards WHERE title = 'Arriving' AND workspace_id = $1",
			[workspace],
		);
		expect(arrived.column_id).toBe(w.backlog);
	});

	it("returns once for two requests at the same moment", async () => {
		await task(s.backlog, "backlog");
		const { token } = await preview();

		const answers = await Promise.all([
			giveBack({ confirm: token }),
			giveBack({ confirm: token }),
		]);

		expect(answers.map((res) => res.status).sort()).toEqual([204, 409]);
	});
});

async function restore(item: { key: string }) {
	const send = (body: object) =>
		h.post(`/trash/${item.key}/restore`, { group: true, ...body });
	let res = await send({});
	if (res.body.code === "restore") {
		res = await send({ confirm: res.body.restore.token });
	}
	expect(res.body, JSON.stringify(res.body)).toHaveProperty("restored");
}

async function trash(item: Item, choices: { children?: "delete" } = {}) {
	const send = async (body: object) =>
		h.post(`/tracker/items/${item.key}/delete`, {
			version: (await h.stored(item.id)).version,
			...choices,
			...body,
		});
	let res = await send({});
	if (res.body.code === "deletion") {
		res = await send({ confirm: res.body.deletion.token });
	}
	expect(res.body, JSON.stringify(res.body)).not.toHaveProperty("error");
}

async function returnAll(moveColumns: { from: number; to: number }[] = []) {
	const { token } = await preview();
	expect((await giveBack({ confirm: token, moveColumns })).status).toBe(204);
}

run("restoring after returning", () => {
	it("puts work deleted before into workspace columns", async () => {
		const early = await task(s.review, "in_progress", "Early");
		const parent = await task(s.backlog, "backlog", "Group");
		const sub = await h.subtask(parent.key);
		await place(sub, s.done, "done");
		await trash(early);
		await trash(parent, { children: "delete" });
		await returnAll();

		await restore(early);
		await restore(parent);

		// The first column of its status, since its own one is retired.
		expect(await columnOf(early)).toBe(w.doing);
		expect(await columnOf(parent)).toBe(w.backlog);
		expect(await columnOf(sub)).toBe(w.done);
	});

	it("puts work deleted after into its own workspace column", async () => {
		const item = await task(s.done, "done");
		await returnAll();
		await trash(item);

		await restore(item);

		expect(await columnOf(item)).toBe(w.done);
	});
});

run("purged cards (#559)", () => {
	const rows = (ids: number[]) =>
		q("SELECT * FROM cards WHERE id = ANY($1) ORDER BY id", [ids]);
	/** What the purge leaves of a deleted card. */
	const purge = (id: number) =>
		q(
			`UPDATE cards SET deleted_at = now() - interval '31 days',
				purged_at = now(), title = 'Deleted item', description = ''
			 WHERE id = $1`,
			[id],
		);
	const without = (row: { column_id: number }) => ({ ...row, column_id: 0 });

	it("moves only the column on customize and nothing on return", async () => {
		const { token } = await preview();
		expect((await giveBack({ confirm: token })).status).toBe(204);
		const parent = await task(w.doing);
		const sub = await h.subtask(parent.key);
		await place(sub, w.review, "in_progress");
		const gone = await task(w.backlog, "backlog", "Gone");
		await purge(sub.id);
		await purge(gone.id);
		const ids = [sub.id, gone.id];
		const before = await rows(ids);

		const res = await h.post(`/tracker/projects/${h.project}/workflow`, {});

		expect(res.status).toBe(201);
		const customized = await rows(ids);
		expect(customized.map(without)).toEqual(before.map(without));
		const copies = res.body.columns.map((c: { id: number }) => c.id);
		// In id order: the Subtask, then the Task.
		expect(customized.map((row) => row.column_id)).toEqual([
			copies[2],
			copies[0],
		]);

		const again = await preview();
		const back = await giveBack({
			confirm: again.token,
			moveColumns: [to(copies[1], w.doing)],
		});

		expect(back.status).toBe(204);
		expect(await rows(ids)).toEqual(customized);
	});
});
