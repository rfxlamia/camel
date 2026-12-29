// server/src/modules/tracker/tracker-epic-state.integration.test.ts
// Requires PostgreSQL. Gated: RUN_INTEGRATION=1
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-epic-state.integration.test.ts
// An Epic's state, its explicit completion and the Done guard on Tasks (#475).
import "dotenv/config";
import cookieParser from "cookie-parser";
import express from "express";
import type { PoolClient } from "pg";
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

import {
	type CollabFixture,
	dropCollabWorkspaces,
	insertCard,
	setupCollabFixture,
} from "../../db/collab-fixture.test-support.js";
import { pool } from "../../db/pool.js";
import { insertSpareColumns } from "../../lib/spare-columns.test-support.js";
import { createErrorHandler } from "../../middleware/error-handler.js";
import { api } from "../../routes.js";

const BASE = 2510; // Unused by the other collab-fixture suites.
const app = express();
app.use(express.json());
app.use(cookieParser());
app.use("/api", api);
app.use(createErrorHandler());

const q = async (text: string, params: unknown[] = []) =>
	(await pool.query(text, params)).rows;

let fx: CollabFixture;
let project: number;

const at = (rest: string, ws = fx.workspaceId) =>
	`/api/workspaces/${ws}${rest}`;

async function insertProject(name: string, ws = fx.workspaceId) {
	const [row] = await q(
		`INSERT INTO tracker_projects (workspace_id, name, position)
		 VALUES ($1, $2, 1000) RETURNING id`,
		[ws, name],
	);
	return row.id as number;
}

const createEpic = (body: object, projectId: number | string = project) =>
	request(app)
		.post(at(`/tracker/projects/${projectId}/epics`))
		.send(body);

/** A Task in the project; a board card unless `placed` is false. */
async function task(
	title: string,
	{ placed = true, projectId = project as number | null } = {},
) {
	const id = await insertCard(
		fx.workspaceId,
		placed ? fx.columnId : null,
		title,
	);
	await q("UPDATE cards SET project_id = $2 WHERE id = $1", [id, projectId]);
	return id;
}

async function resetFixture() {
	fx = await setupCollabFixture(BASE);
	await q("DELETE FROM tracker_projects WHERE workspace_id = ANY($1)", [
		[fx.workspaceId, fx.foreignWorkspaceId],
	]);
	Object.assign(currentUser, fx.member);
	project = await insertProject("Launch");
	mockPublishEvent.mockReset().mockResolvedValue(undefined);
}

async function epic(title = "Checkout", projectId = project) {
	const res = await createEpic({ title }, projectId);
	expect(res.status).toBe(201);
	return res.body.id as number;
}
type Slot = "backlog" | "todo" | "in_progress" | "done" | "canceled";
const REOPEN = "This task's Epic is Done. Reopen the Epic first.";

const statusId = async (slot: Slot) =>
	(
		await q(
			`SELECT id FROM tracker_vocabularies
			 WHERE workspace_id = $1 AND kind = 'status' AND slot = $2`,
			[fx.workspaceId, slot],
		)
	)[0].id as number;
const stored = async (id: number) =>
	(await q("SELECT * FROM cards WHERE id = $1", [id]))[0];
const patchEpic = (id: number, body: object) =>
	request(app)
		.patch(at(`/tracker/epics/${id}`))
		.send(body);
const stateEvents = (id: number) =>
	q(
		`SELECT payload FROM card_events
		 WHERE card_id = $1 AND event_type = 'tracker_epic_updated' ORDER BY id`,
		[id],
	);

let doneColumn: number;
let nextKey = 9000;
/** A stored Task of the project with this status; Done cards sit in Done. */
async function addTask(
	slot: Slot,
	{ placed = true, epicId = null as number | null } = {},
) {
	const id = await task("Task", { placed });
	nextKey += 1;
	await q(
		`UPDATE cards SET key_number = $2, status_id = $3, epic_id = $4,
		 column_id = CASE WHEN column_id IS NULL THEN NULL WHEN $5 THEN $6 ELSE column_id END
		 WHERE id = $1`,
		[id, nextKey, await statusId(slot), epicId, slot === "done", doneColumn],
	);
	return id;
}
async function setState(id: number, slot: Slot) {
	await q("UPDATE cards SET status_id = $2 WHERE id = $1", [
		id,
		await statusId(slot),
	]);
}
/** A Done Epic holding one finished Task. */
async function doneEpic({ placed = true } = {}) {
	const id = await epic();
	const taskId = await addTask("done", { placed, epicId: id });
	const res = await patchEpic(id, { version: 1, state: "done" });
	expect(res.status).toBe(200);
	return { id, taskId };
}
const itemUrl = async (id: number) =>
	at(`/work-items/CW-${(await stored(id)).key_number}`);

describe.runIf(process.env.RUN_INTEGRATION)("an Epic's state", () => {
	beforeEach(async () => {
		await resetFixture();
		const [row] = await q(
			`INSERT INTO columns (title, position, is_done, workspace_id)
			 VALUES ('Done', 2000, true, $1) RETURNING id`,
			[fx.workspaceId],
		);
		doneColumn = row.id;
		await insertSpareColumns(fx.workspaceId);
	});

	afterAll(async () => {
		await dropCollabWorkspaces(BASE);
		await pool.end();
	});

	describe("changing it", () => {
		it("moves between every pair of states with one event each", async () => {
			const states = ["planned", "in_progress", "done", "canceled"];
			const id = await epic();
			await addTask("done", { epicId: id });
			let version = 1;
			let from = "planned";
			const expected: object[] = [];
			const path = states.flatMap((a) =>
				states.filter((b) => b !== a).flatMap((b) => [a, b]),
			);
			for (const to of path) {
				if (to === from) continue;
				const res = await patchEpic(id, { version, state: to });
				expect(res.status).toBe(200);
				version += 1;
				expect(res.body).toMatchObject({ state: to, version });
				expected.push({ changed: ["state"], from, to });
				from = to;
			}
			const events = await stateEvents(id);
			expect(events).toHaveLength(expected.length);
			expect(events.map((e) => e.payload)).toEqual(
				expected.map((details) => expect.objectContaining(details)),
			);
			const same = await patchEpic(id, { version, state: from });
			expect(same.body.version).toBe(version);
			expect(await stateEvents(id)).toHaveLength(expected.length);
		});

		it("records one event for a state and title change", async () => {
			const id = await epic();
			const res = await patchEpic(id, {
				version: 1,
				state: "in_progress",
				title: "New",
			});
			expect(res.body).toMatchObject({ state: "in_progress", title: "New" });
			const events = await stateEvents(id);
			expect(events.map((e) => e.payload.changed)).toEqual([
				["title", "state"],
			]);
		});

		it("answers 400 for an unknown state and 409 for a stale version", async () => {
			const id = await epic();
			const bad = await patchEpic(id, { version: 1, state: "backlog" });
			expect(bad.status).toBe(400);
			const stale = await patchEpic(id, { version: 9, state: "done" });
			expect(stale.status).toBe(409);
			expect(stale.body.code).toBe("version_conflict");
		});

		it("completes an Epic without a completed Task or any Task", async () => {
			const id = await epic();
			const res = await patchEpic(id, { version: 1, state: "done" });
			expect(res.status).toBe(200);
			expect(res.body).toMatchObject({ state: "done", completionReason: null });
			expect(res.body.completedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
		});

		it("asks for a reason to complete with open work and leaves the Tasks open", async () => {
			const id = await epic();
			await addTask("done", { epicId: id });
			const first = await addTask("backlog", { epicId: id });
			const second = await addTask("in_progress", {
				epicId: id,
				placed: false,
			});
			const refused = async (body: object, field: string, text?: string) => {
				const res = await patchEpic(id, { version: 1, state: "done", ...body });
				expect(res.status).toBe(400);
				expect(Object.keys(res.body.fieldErrors)).toEqual([field]);
				if (text) expect(res.body.error).toBe(text);
			};
			await refused(
				{},
				"reason",
				"This Epic has 2 open tasks. Give a reason to complete it.",
			);
			await refused({ reason: "   " }, "reason");
			await refused({ reason: "x".repeat(501) }, "reason");
			await refused(
				{ reason: "Cut scope", completedOn: "2999-01-01" },
				"completedOn",
			);
			expect((await stored(id)).version).toBe(1);
			expect(await stateEvents(id)).toEqual([]);

			const res = await patchEpic(id, {
				version: 1,
				state: "done",
				reason: "  Cut scope ",
				completedOn: "2026-12-01",
			});
			expect(res.status).toBe(200);
			expect(res.body).toMatchObject({
				state: "done",
				completedOn: "2026-12-01",
				completionReason: "Cut scope",
			});
			expect((await stored(first)).status_id).toBe(await statusId("backlog"));
			expect((await stored(second)).status_id).toBe(
				await statusId("in_progress"),
			);
			const events = await stateEvents(id);
			expect(events.at(-1)?.payload).toMatchObject({
				changed: ["state"],
				to: "done",
				openTasks: 2,
				reason: "Cut scope",
			});
		});

		it("needs no reason once the open Tasks are finished, and keeps none", async () => {
			const id = await epic();
			const open = await addTask("todo", { epicId: id });
			await setState(open, "canceled");
			const res = await patchEpic(id, {
				version: 1,
				state: "done",
				reason: "Not needed",
			});
			expect(res.status).toBe(200);
			expect(res.body.completionReason).toBeNull();
		});

		it("accepts a completion date up to tomorrow and refuses the day after", async () => {
			const id = await epic();
			const day = async (offset: number) =>
				(await q("SELECT (current_date + $1::int)::text AS d", [offset]))[0]
					.d as string;
			const late = await patchEpic(id, {
				version: 1,
				state: "done",
				completedOn: await day(2),
			});
			expect(late.status).toBe(400);
			const edge = await patchEpic(id, {
				version: 1,
				state: "done",
				completedOn: await day(1),
			});
			expect(edge.status).toBe(200);
			expect(edge.body.completedOn).toBe(await day(1));
		});

		const addSubtask = async (parentId: number, slot: Slot) => {
			nextKey += 1;
			const [row] = await q(
				`INSERT INTO cards (workspace_id, title, item_type, parent_id, status_id, position, key_number)
				 VALUES ($1, 'Sub', 'subtask', $2, $3, 0, $4) RETURNING id`,
				[fx.workspaceId, parentId, await statusId(slot), nextKey],
			);
			return row.id as number;
		};

		it("completes with a reason when an open Task has an open Subtask", async () => {
			const id = await epic();
			const parent = await addTask("todo", { epicId: id, placed: false });
			await addSubtask(parent, "in_progress");
			const res = await patchEpic(id, {
				version: 1,
				state: "done",
				reason: "Later",
			});
			expect(res.status).toBe(200);
		});

		it("keeps refusing Done while a canceled Task still has an open Subtask", async () => {
			const id = await epic();
			const parent = await addTask("todo", { epicId: id, placed: false });
			await addSubtask(parent, "in_progress");
			await setState(parent, "canceled");
			const res = await patchEpic(id, { version: 1, state: "done" });
			expect([res.status, res.body.code]).toEqual([
				409,
				"epic_has_open_subtasks",
			]);
		});

		it("lets an open Task of a Done Epic come back from the trash and hold an open Subtask", async () => {
			const id = await epic();
			const kept = await addTask("todo", { epicId: id, placed: false });
			const trashed = await addTask("todo", { epicId: id, placed: false });
			await q("UPDATE cards SET deleted_at = now() WHERE id = $1", [trashed]);
			const res = await patchEpic(id, {
				version: 1,
				state: "done",
				reason: "Later",
			});
			expect(res.status).toBe(200);
			await q("UPDATE cards SET deleted_at = NULL WHERE id = $1", [trashed]);
			await addSubtask(kept, "todo");
			expect((await stored(trashed)).deleted_at).toBeNull();
		});

		it("refuses an open Subtask under a canceled Task of a Done Epic", async () => {
			const id = await epic();
			const parent = await addTask("done", { epicId: id, placed: false });
			await patchEpic(id, { version: 1, state: "done" });
			await setState(parent, "canceled");
			await expect(addSubtask(parent, "todo")).rejects.toMatchObject({
				constraint: "cards_done_epic",
			});
		});

		it("refuses to complete or reopen an Epic of an archived project", async () => {
			const id = await epic();
			const done = await patchEpic(id, { version: 1, state: "done" });
			expect(done.status).toBe(200);
			const before = await stored(id);
			await q("UPDATE tracker_projects SET archived_at = now() WHERE id = $1", [
				project,
			]);
			for (const body of [
				{ version: 2, state: "in_progress" },
				{ version: 2, title: "Renamed" },
			]) {
				const res = await patchEpic(id, body);
				expect(res.status).toBeGreaterThanOrEqual(400);
				expect(res.status).toBeLessThan(500);
			}
			const row = await stored(id);
			expect(row).toMatchObject({ version: 2, title: before.title });
			expect(row.completed_on).not.toBeNull();
		});

		it("takes a reason or date only together with Done", async () => {
			const id = await epic();
			const res = await patchEpic(id, { version: 1, reason: "Why" });
			expect(res.status).toBe(400);
			expect(res.body.fieldErrors).toHaveProperty("reason");
		});

		it("clears the completion when the Epic is reopened by PATCH", async () => {
			const id = await epic();
			await addTask("todo", { epicId: id });
			await patchEpic(id, { version: 1, state: "done", reason: "Later" });
			const res = await patchEpic(id, { version: 2, state: "in_progress" });
			expect(res.status).toBe(200);
			expect(res.body).toMatchObject({
				state: "in_progress",
				completedOn: null,
				completionReason: null,
			});
			expect((await stateEvents(id)).at(-1)?.payload).toMatchObject({
				from: "done",
				to: "in_progress",
				reopened: true,
			});
		});

		it("lets an open Task of a Done Epic change status but not a new one join", async () => {
			const id = await epic();
			const task = await addTask("todo", { epicId: id, placed: false });
			await patchEpic(id, { version: 1, state: "done", reason: "Later" });
			const started = await request(app)
				.patch(await itemUrl(task))
				.send({ statusId: await statusId("in_progress") });
			expect(started.status).toBe(200);
			const other = await addTask("todo", { placed: false });
			const join = await request(app)
				.patch(await itemUrl(other))
				.send({ epicId: id });
			expect(join.status).toBeGreaterThanOrEqual(400);
			expect((await stored(other)).epic_id).toBeNull();
		});

		it("stays open when its last open Task finishes", async () => {
			const id = await epic();
			const last = await addTask("todo", { epicId: id, placed: false });
			const res = await request(app)
				.patch(await itemUrl(last))
				.send({ statusId: await statusId("done") });
			expect(res.status).toBe(200);
			const list = await request(app).get(
				at(`/tracker/projects/${project}/epics`),
			);
			expect(list.body.epics[0]).toMatchObject({
				state: "planned",
				version: 1,
			});
		});
	});

	describe("while it is Done", () => {
		const everything = () =>
			Promise.all([
				q("SELECT * FROM cards WHERE workspace_id = $1 ORDER BY id", [
					fx.workspaceId,
				]),
				q("SELECT * FROM columns WHERE workspace_id = $1 ORDER BY id", [
					fx.workspaceId,
				]),
				q("SELECT id FROM card_events WHERE workspace_id = $1", [
					fx.workspaceId,
				]),
			]);
		/** `epicId`: the change may be confirmed (#476), so the Epic is listed. */
		async function expectRefused(
			send: () => Promise<request.Response>,
			epicId?: number,
		) {
			const before = await everything();
			mockPublishEvent.mockClear();
			const res = await send();
			if (epicId === undefined) {
				expect(res.body).toEqual({ error: REOPEN, code: "epic_done" });
			} else {
				expect(res.body).toMatchObject({
					code: "completed_ancestors",
					ancestors: [{ id: epicId, type: "epic", version: 2 }],
				});
			}
			expect(res.status).toBe(409);
			expect(await everything()).toEqual(before);
			expect(mockPublishEvent).not.toHaveBeenCalled();
		}

		it.each([
			true,
			false,
		])("refuses to link an open Task (board card: %s)", async (placed) => {
			const { id } = await doneEpic();
			const open = await addTask("todo", { placed });
			const url = placed ? at(`/cards/${open}`) : await itemUrl(open);
			await expectRefused(
				async () => request(app).patch(url).send({ epicId: id }),
				id,
			);
		});

		it.each([
			"/cards",
			"/work-items",
		])("refuses to create a Task in it through POST %s", async (url) => {
			const { id } = await doneEpic();
			await expectRefused(
				async () =>
					request(app)
						.post(at(url))
						.send({ title: "Late", projectId: project, epicId: id }),
				id,
			);
		});

		it("refuses to reopen a board card by move or status", async () => {
			const { id, taskId } = await doneEpic();
			await expectRefused(
				async () =>
					request(app)
						.post(at(`/cards/${taskId}/move`))
						.send({ toColumnId: fx.columnId, index: 0 }),
				id,
			);
			const backlog = await statusId("backlog");
			const url = await itemUrl(taskId);
			// The fixture has a spare Backlog column too, so the change names one.
			const named = { statusId: backlog, columnId: fx.columnId };
			await expectRefused(async () => request(app).patch(url).send(named), id);
		});

		it("refuses to reopen an unplaced Task alone or with other fields", async () => {
			const { id, taskId } = await doneEpic({ placed: false });
			const url = await itemUrl(taskId);
			const todo = await statusId("todo");
			for (const body of [{ statusId: todo }, { statusId: todo, title: "x" }]) {
				await expectRefused(async () => request(app).patch(url).send(body), id);
			}
		});

		it("refuses a column change that would reopen its Tasks", async () => {
			await doneEpic();
			await expectRefused(async () =>
				request(app)
					.patch(at(`/columns/${doneColumn}`))
					.send({ isDone: false }),
			);
			await expectRefused(async () =>
				request(app)
					.patch(at(`/columns/${fx.columnId}`))
					.send({ isDone: true }),
			);
		});

		it("deletes a column without reopening anything", async () => {
			const { id, taskId } = await doneEpic();
			const loose = await addTask("done", { placed: false, epicId: id });
			const res = await request(app)
				.delete(at(`/columns/${fx.columnId}`))
				.send({});
			expect(res.status).toBeLessThan(300);
			for (const card of [taskId, loose]) {
				expect((await stored(card)).status_id).toBe(await statusId("done"));
			}
		});

		it("accepts closed Tasks and lets them move, change and leave", async () => {
			const { id, taskId } = await doneEpic();
			const other = await addTask("done");
			const canceled = await addTask("canceled", { placed: false });
			const link = await request(app)
				.patch(at(`/cards/${other}`))
				.send({ epicId: id, title: "Linked" });
			expect(link.status).toBe(200);
			const linkLoose = await request(app)
				.patch(await itemUrl(canceled))
				.send({ epicId: id });
			expect(linkLoose.status).toBe(200);
			const reorder = await request(app)
				.post(at(`/cards/${taskId}/move`))
				.send({ toColumnId: doneColumn, index: 1 });
			expect(reorder.status).toBe(200);
			const leave = await request(app)
				.patch(at(`/cards/${taskId}`))
				.send({ epicId: null });
			expect(leave.status).toBe(200);
			expect((await stored(id)).status_id).toBe(await statusId("done"));
		});

		it("lets Tasks reopen once the Epic is reopened", async () => {
			const { id, taskId } = await doneEpic();
			await patchEpic(id, { version: 2, state: "in_progress" });
			const res = await request(app)
				.post(at(`/cards/${taskId}/move`))
				.send({ toColumnId: fx.columnId, index: 0 });
			expect(res.status).toBe(200);
		});
	});

	describe("at the same time as a Task", () => {
		/** Runs `body` with a second connection in an open transaction. */
		async function withHolder(body: (sql: typeof q) => Promise<void>) {
			const holder = await pool.connect();
			try {
				await holder.query("BEGIN");
				await body(
					async (text, params = []) => (await holder.query(text, params)).rows,
				);
			} finally {
				await holder.query("ROLLBACK").catch(() => undefined);
				holder.release();
			}
		}
		const blocked = () =>
			vi.waitFor(async () => {
				const [row] = await q(
					`SELECT count(*)::int AS n FROM pg_stat_activity
					 WHERE datname = current_database() AND wait_event_type = 'Lock'`,
				);
				expect(row.n).toBe(1);
			});
		const SET = "UPDATE cards SET status_id = $2 WHERE id = $1";

		it("refuses a reopen that waited for the completion", async () => {
			const id = await epic();
			const taskId = await addTask("done", { epicId: id });
			await withHolder(async (sql) => {
				await sql(SET, [id, await statusId("done")]);
				const move = request(app)
					.post(at(`/cards/${taskId}/move`))
					.send({ toColumnId: fx.columnId, index: 0 })
					.then((res) => [res.status, res.body.code]);
				await blocked();
				await sql("COMMIT");
				expect(await move).toEqual([409, "completed_ancestors"]);
			});
		});

		it("refuses a completion that waited for the reopen", async () => {
			const id = await epic();
			const taskId = await addTask("done", { epicId: id });
			await withHolder(async (sql) => {
				await sql(SET, [taskId, await statusId("todo")]);
				const complete = patchEpic(id, { version: 1, state: "done" }).then(
					(res) => [res.status, res.body.code],
				);
				await blocked();
				await sql("COMMIT");
				expect(await complete).toEqual([400, undefined]);
			});
		});

		it("starts an Epic and a Task in it without a deadlock", async () => {
			const id = await epic();
			const taskId = await addTask("done", { epicId: id, placed: false });
			const started = await statusId("in_progress");
			const url = await itemUrl(taskId);
			await withHolder(async (sql) => {
				await sql("SELECT 1 FROM cards WHERE id = $1 FOR NO KEY UPDATE", [id]);
				const start = request(app)
					.patch(url)
					.send({ statusId: started })
					.then((res) => res.status);
				await blocked();
				await sql(SET, [id, started]);
				await sql("COMMIT");
				expect(await start).toBe(200);
			});
		});
	});
});
