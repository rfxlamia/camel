// #409: managers hear who added Tasks to a running sprint or took them out.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-sprint-notices.integration.test.ts
// Stop a dev server on the same database first: it sends these notices too.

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

const pushed = vi.hoisted(() => ({ created: vi.fn(), updated: vi.fn() }));
vi.mock("../notifications/sse.js", async (original) => ({
	...(await original<object>()),
	pushNotificationToUser: pushed.created,
	pushNotificationUpdate: pushed.updated,
}));

import { sendSprintChangeNotices } from "../notifications/index.js";

const BASE = 2680;
const h = createSubtaskHarness(BASE, currentUser);
const person = (n: number, displayName: string) => ({
	id: BASE * 10 + n,
	username: `notices${n}`,
	displayName,
});
const DINA = person(4, "Dina");
const RAKA = person(5, "Raka");
const BUDI = person(6, "Budi");
const ADMIN = person(7, "Ade");
const DATES = { startDate: "2026-01-01", endDate: "2099-01-01" };

let sprint: number;
let next: number;

const as = (user: { id: number }) => Object.assign(currentUser, user);
const ok = async (sending: Promise<request.Response>) => {
	const res = await sending;
	expect(res.body.error).toBeUndefined();
	expect(res.status).toBeLessThan(300);
	return res.body;
};
const taskIn = (sprintId: number | null, title = "Task"): Promise<Item> =>
	h.task(title, { projectId: h.project, ...(sprintId && { sprintId }) });
const place = async (item: Item, sprintId: number | null) =>
	ok(
		h.patch(`/work-items/${item.key}/sprint`, {
			version: (await h.stored(item.id)).version,
			sprintId,
		}),
	);
const remove = async (path: string) => {
	const res = await request(h.app).delete(h.at(path));
	expect(res.status).toBe(204);
};
const notices = async (user: { id: number }) =>
	(
		await q(
			`SELECT title FROM notifications
			 WHERE user_id = $1 AND type = 'sprint_changed' ORDER BY id`,
			[user.id],
		)
	).map((row) => row.title as string);
/** What everyone is told, by name. */
const told = async () => {
	await sendSprintChangeNotices();
	const all: Record<string, string[]> = {};
	for (const user of [h.fx.member, DINA, RAKA, BUDI, ADMIN]) {
		const titles = await notices(user);
		if (titles.length > 0) all[user.displayName] = titles;
	}
	return all;
};
const setManagers = async (...users: { id: number }[]) => {
	await q("DELETE FROM tracker_project_managers WHERE project_id = $1", [
		h.project,
	]);
	for (const { id } of users) {
		await q(
			`INSERT INTO tracker_project_managers (project_id, workspace_id, user_id)
			 VALUES ($1, $2, $3)`,
			[h.project, BASE, id],
		);
	}
};

beforeEach(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await h.reset();
	await q("UPDATE tracker_projects SET sprints_enabled = true WHERE id = $1", [
		h.project,
	]);
	for (const user of [DINA, RAKA, BUDI, ADMIN]) {
		await q(
			`INSERT INTO users (id, username, display_name, password_hash)
			 VALUES ($1, $2, $3, 'hashed') ON CONFLICT (id) DO NOTHING`,
			[user.id, user.username, user.displayName],
		);
		await q(
			`INSERT INTO workspace_members (workspace_id, user_id, role)
			 VALUES ($1, $2, $3) ON CONFLICT (workspace_id, user_id) DO NOTHING`,
			[BASE, user.id, user === ADMIN ? "admin" : "member"],
		);
	}
	const sprints = `/tracker/projects/${h.project}/sprints`;
	sprint = (await ok(h.post(sprints, DATES))).id;
	next = (await ok(h.post(sprints, DATES))).id;
	await ok(h.post(`/tracker/sprints/${sprint}/start`, { version: 1 }));
	await setManagers(DINA, RAKA);
	as(BUDI);
	pushed.created.mockClear();
	pushed.updated.mockClear();
});

afterAll(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await dropCollabWorkspaces(BASE);
	await q("DELETE FROM users WHERE id = ANY($1)", [
		[DINA, RAKA, BUDI, ADMIN].map(({ id }) => id),
	]);
	await pool.end();
});

describe.skipIf(!process.env.RUN_INTEGRATION)("notices to managers", () => {
	it("tells each manager once, with the project to open (S6.1)", async () => {
		await place(await taskIn(null), sprint);
		const text = ["Budi changed Sprint 1: 1 task added"];
		expect(await told()).toEqual({ Dina: text, Raka: text });
		expect(await told()).toEqual({ Dina: text, Raka: text });
		expect(pushed.created.mock.calls.map(([user]) => user)).toEqual([
			DINA.id,
			RAKA.id,
		]);
		as(DINA);
		const { notifications, unreadCount } = (await h.get("/notifications")).body;
		expect(unreadCount).toBe(1);
		expect(notifications).toEqual([
			expect.objectContaining({
				type: "sprint_changed",
				body: "Launch",
				projectId: h.project,
				actorId: BUDI.id,
				cardId: null,
				readAt: null,
			}),
		]);
	});

	it("updates an unread notice, and starts a new one once it is read (S6.2)", async () => {
		const first = await taskIn(sprint);
		await told();
		for (let i = 0; i < 4; i++) await taskIn(sprint);
		await place(first, null);
		const text = "Budi changed Sprint 1: 5 tasks added, 1 removed";
		expect(await told()).toEqual({ Dina: [text], Raka: [text] });
		expect(pushed.updated).toHaveBeenCalledTimes(2);
		expect(pushed.updated).toHaveBeenCalledWith(
			DINA.id,
			BASE,
			expect.objectContaining({ title: text, read_at: null }),
		);

		as(DINA);
		await ok(h.post("/notifications/read-all", {}));
		as(BUDI);
		await place(first, sprint);
		// Each one's numbers count since their own notice.
		expect(await told()).toEqual({
			Dina: [text, "Budi changed Sprint 1: 1 task added"],
			Raka: ["Budi changed Sprint 1: 6 tasks added, 1 removed"],
		});
	});

	it("keeps a notice per actor, and tells no one about their own change (S6.2, S6.3)", async () => {
		const task = await taskIn(sprint);
		as(RAKA);
		await place(task, null);
		expect(await told()).toEqual({
			Dina: [
				"Budi changed Sprint 1: 1 task added",
				"Raka changed Sprint 1: 1 task removed",
			],
			Raka: ["Budi changed Sprint 1: 1 task added"],
		});
		await q("DELETE FROM notifications WHERE workspace_id = $1", [BASE]);
		await setManagers(RAKA);
		await place(task, sprint);
		expect(await told()).toEqual({});
	});

	it("tells Owners and Admins of a project without managers (S6.4)", async () => {
		await setManagers();
		await taskIn(sprint);
		const text = ["Budi changed Sprint 1: 1 task added"];
		expect(await told()).toEqual({
			[h.fx.member.displayName]: text,
			Ade: text,
		});
	});

	it("loses and repeats nothing when changes and runs overlap (S6.2)", async () => {
		const items: Item[] = [];
		for (let i = 0; i < 12; i++) items.push(await taskIn(null, `Task ${i}`));
		await Promise.all(
			items.flatMap((item, i) => [
				place(item, sprint),
				...(i % 3 === 0 ? [sendSprintChangeNotices()] : []),
			]),
		);
		const text = ["Budi changed Sprint 1: 12 tasks added"];
		expect(await told()).toEqual({ Dina: text, Raka: text });
	});

	it("says nothing about a planned sprint, a status, an order, a start or an end (S6.5)", async () => {
		const task = await taskIn(next);
		await place(task, null);
		await place(task, next);
		const [running, other] = [await taskIn(sprint), await taskIn(sprint)];
		await told();
		await q("DELETE FROM notifications WHERE workspace_id = $1", [BASE]);
		await ok(
			h.patch(`/work-items/${other.key}/sprint`, {
				version: 1,
				sprintId: sprint,
				beforeKey: running.key,
			}),
		);
		const done = await h.insertColumn("Done", { isDone: true, role: "todo" });
		await ok(
			h.post(`/cards/${running.id}/move`, { toColumnId: done, index: 0 }),
		);
		as(h.fx.member);
		await ok(
			h.post(`/tracker/sprints/${sprint}/end`, { version: 2, moveTo: next }),
		);
		await ok(h.post(`/tracker/sprints/${next}/start`, { version: 1 }));
		expect(await told()).toEqual({});
	});

	it.each<[string, (task: Item) => Promise<unknown>]>([
		[
			"a Board edit",
			(task) => ok(h.confirmedPatch(`/cards/${task.id}`, { projectId: null })),
		],
		["a Board deletion", (task) => remove(`/cards/${task.id}`)],
		[
			"a Tracker edit",
			async (task) =>
				ok(
					h.confirmedPatch(`/work-items/${task.key}`, {
						version: (await h.stored(task.id)).version,
						projectId: null,
					}),
				),
		],
		["a Tracker deletion", (task) => remove(`/work-items/${task.key}`)],
		[
			"a deleted column",
			async (task) => {
				const column = await h.insertColumn("Doing");
				await ok(
					h.post(`/cards/${task.id}/move`, { toColumnId: column, index: 0 }),
				);
				expect(
					(await deleteColumnAndCards(h.app, h.at(`/columns/${column}`)))
						.status,
				).toBe(204);
			},
		],
	])("tells about a Task that leaves through %s, but not the actor (S6.5)", async (name, leave) => {
		// A manager with every right makes the change.
		await setManagers(h.fx.member, RAKA);
		as(h.fx.member);
		// Cards on the Board are not edited through the Tracker.
		const task = name.includes("Tracker")
			? await h.unplacedTask()
			: await taskIn(null);
		await place(task, sprint);
		await told();
		await q("DELETE FROM notifications WHERE workspace_id = $1", [BASE]);
		await leave(task);
		expect(await told()).toEqual({
			Raka: ["Collab Alice changed Sprint 1: 1 task removed"],
		});
	});

	it("waits for a locked workspace, then tells it all", async () => {
		await taskIn(sprint);
		const client = await pool.connect();
		try {
			await client.query("BEGIN");
			await client.query("SELECT id FROM workspaces WHERE id = $1 FOR UPDATE", [
				BASE,
			]);
			expect(await told()).toEqual({});
		} finally {
			await client.query("ROLLBACK");
			client.release();
		}
		expect(await told()).toHaveProperty("Dina");
	});
});
