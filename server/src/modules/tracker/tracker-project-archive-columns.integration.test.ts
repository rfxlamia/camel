// #564: the Board and its columns, while Tasks of an archived project are hidden
// in them.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-project-archive-columns.integration.test.ts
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

import request from "supertest";
import { dropCollabWorkspaces } from "../../db/collab-fixture.test-support.js";
import { pool } from "../../db/pool.js";
import { createProjectLifecycleHarness } from "./project-lifecycle-harness.test-support.js";
import { createProjectMoveHarness } from "./project-move-harness.test-support.js";
import {
	createSubtaskHarness,
	type Item,
	q,
} from "./subtask-harness.test-support.js";

const BASE = 55790;
const h = createSubtaskHarness(BASE, currentUser);
const m = createProjectMoveHarness(h, mockPublishEvent);
const p = createProjectLifecycleHarness(h, m);
const run = describe.skipIf(!process.env.RUN_INTEGRATION);

beforeEach(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await h.reset();
	await p.setRole("owner");
	mockPublishEvent.mockReset().mockResolvedValue(undefined);
});

afterAll(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await dropCollabWorkspaces(BASE);
	await pool.end();
});

const limit = (column: number, wip: number | null) =>
	q("UPDATE columns SET wip_limit = $2 WHERE id = $1", [column, wip]);
const inColumn = async (column: number) =>
	(
		await q(
			`SELECT id FROM cards WHERE column_id = $1 AND deleted_at IS NULL
			 ORDER BY position`,
			[column],
		)
	).map(({ id }) => id as number);
const versionOf = async ({ id }: { id: number }) =>
	(await h.stored(id)).version;
/** A Task without a project. */
const loose = (title: string) => h.task(title, {});
const put =
	(item: Item, column: number, index = 0) =>
	async () =>
		h.post(`/cards/${item.id}/move`, {
			toColumnId: column,
			index,
			version: await versionOf(item),
		});
const ARCHIVED = { code: "project_archived" };

run("a WIP limit does not count hidden Tasks", () => {
	let doing: number;
	/** A Task of the archived project in Doing, which holds one Task. */
	async function hidden() {
		doing = await h.insertColumn("Doing");
		const task = await h.task("Hidden");
		await put(task, doing)();
		await p.archived();
		await limit(doing, 1);
		return task;
	}

	it("for a move, and still counts the others", async () => {
		await hidden();
		expect((await put(await loose("One"), doing)()).status).toBe(200);
		const full = await put(await loose("Two"), doing)();
		expect(full.status).toBe(409);
	});

	it("for a change of status", async () => {
		const hiddenTask = await hidden();
		const one = await loose("One");
		const res = await h.patch(`/work-items/${one.key}`, {
			statusId: await h.statusId("in_progress"),
			version: one.version,
		});
		expect(res.body).toMatchObject({ columnId: doing });
		expect(res.status).toBe(200);
		expect(await inColumn(doing)).toEqual([hiddenTask.id, one.id]);
	});

	it("for a new Task, a restored one and an Epic that becomes a Task", async () => {
		const backlog = h.fx.columnId;
		await h.task("Hidden");
		const shown = await h.insertProject("Shown");
		const epic = await h.epic("Checkout", shown);
		await p.archived();
		await limit(backlog, 1);
		const one = await loose("One");
		await m.set(one.id, "deleted_at", new Date());
		const preview = await h.post(`/work-items/${epic.key}/convert`, {
			to: "task",
			version: epic.version,
		});
		expect(preview.body).toMatchObject({ code: "conversion" });
		expect(JSON.stringify(preview.body)).not.toContain("WIP");
		expect((await h.post(`/trash/${one.key}/restore`, {})).status).toBe(200);
	});

	it("for a Subtask that becomes a Task", async () => {
		const hiddenTask = await hidden();
		const parent = await loose("Parent");
		const sub = await h.subtask(parent.key, "Step");
		await m.set(sub.id, "column_id", doing);
		const ask = async () =>
			JSON.stringify(
				(
					await h.post(`/work-items/${sub.key}/convert`, {
						to: "task",
						version: await versionOf(sub),
					})
				).body,
			);
		expect(await ask()).not.toMatch(/limit/i);
		await p.unarchive();
		expect(await ask()).toMatch(/limit/i);
		expect(await inColumn(doing)).toContain(hiddenTask.id);
	});
});

run("places among hidden Tasks", () => {
	it("counts the cards that the Board shows", async () => {
		const [hidden, a, b, c] = [
			await h.task("Hidden"),
			await loose("A"),
			await loose("B"),
			await loose("C"),
		];
		await p.archived();
		expect((await put(c, h.fx.columnId, 1)()).status).toBe(200);
		const order = await inColumn(h.fx.columnId);
		expect(order.filter((id) => id !== hidden.id)).toEqual([a.id, c.id, b.id]);
		expect(order).toHaveLength(4);
	});
});

run("a workspace column with hidden Tasks", () => {
	const del = (path: string, body?: object) =>
		request(h.app).delete(h.at(path)).send(body);
	const DELETION = (column: number) => `/columns/${column}`;

	async function setup() {
		const [review, doing] = [
			await h.insertColumn("Review"),
			await h.insertColumn("Doing", { position: 3000 }),
		];
		const [hidden, live] = [await h.task("Hidden"), await loose("Live")];
		await put(hidden, review)();
		await put(live, review, 1)();
		await p.archived();
		return { review, doing, hidden, live };
	}
	const token = async (column: number) =>
		(await h.get(`${DELETION(column)}/deletion`)).body;

	it("is deleted only when they move along", async () => {
		const { review, doing, hidden, live } = await setup();
		const preview = await token(review);
		expect(preview.cards).toMatchObject([
			{ id: hidden.id, archived: true },
			{ id: live.id, archived: false },
		]);
		const before = await h.snapshot();
		const refused = await del(DELETION(review), {
			token: preview.token,
			moveCardIds: [live.id],
			toColumnId: doing,
		});
		expect(refused.body).toMatchObject({ code: "column_has_archived_tasks" });
		expect(refused.status).toBe(409);
		expect(await h.snapshot()).toEqual(before);

		// One free place, for the one that people see, and a fixed assignee.
		await limit(doing, 1);
		await q(
			"UPDATE columns SET is_signable = true, signable_assignee_id = $2 WHERE id = $1",
			[doing, h.fx.member.id],
		);
		const done = await del(DELETION(review), {
			token: (await token(review)).token,
			moveCardIds: [hidden.id, live.id],
			toColumnId: doing,
		});
		expect(done.status).toBe(204);
		expect(await inColumn(doing)).toEqual([hidden.id, live.id]);
		expect(
			await q("SELECT card_id FROM card_assignees WHERE card_id = ANY($1)", [
				[hidden.id, live.id],
			]),
		).toEqual([{ card_id: live.id }]);
		const again = await h.patch(`/cards/${hidden.id}`, {
			title: "New",
			version: await versionOf(hidden),
		});
		expect(again.body).toMatchObject(ARCHIVED);
	});

	it("changes its role for them too", async () => {
		const { review, hidden, live } = await setup();
		const res = await h.patch(DELETION(review), { statusRole: "todo" });
		expect(res.status).toBe(200);
		const todo = await h.statusId("todo");
		expect((await h.stored(hidden.id)).status_id).toBe(todo);
		expect((await h.stored(live.id)).status_id).toBe(todo);
		expect((await put(hidden, h.fx.columnId)()).body).toMatchObject(ARCHIVED);
	});

	it("is not what an archived project's own column is", async () => {
		const f = await p.fullProject({ own: true });
		await p.archived();
		const before = await h.snapshot();
		const working = f.columns[1]!;
		expect(
			(await h.patch(DELETION(working), { statusRole: "todo" })).body,
		).toMatchObject(ARCHIVED);
		const { token: seen, cards } = await token(working);
		const gone = await del(DELETION(working), {
			token: seen,
			moveCardIds: cards.map(({ id }: { id: number }) => id),
			toColumnId: f.columns[0],
		});
		expect(gone.body).toMatchObject(ARCHIVED);
		expect(await h.snapshot()).toEqual(before);
	});
});
