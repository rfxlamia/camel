// #409: the append-only log of a running sprint, for every path that changes one
// of its Tasks. Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-sprint-log.integration.test.ts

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
	during,
	type Item,
	q,
} from "./subtask-harness.test-support.js";

const BASE = 2650;
const h = createSubtaskHarness(BASE, currentUser);
const PLAIN = { id: BASE * 10 + 5, username: "logger", displayName: "Pia" };

let sprint: number;
let planned: number;
let doing: number;
let done: number;

const post = async (path: string, body: object, status = 200) => {
	const res = await h.post(path, body);
	expect(res.body.error).toBeUndefined();
	expect(res.status).toBe(status);
	return res.body;
};
const plan = async () =>
	(
		await post(
			`/tracker/projects/${h.project}/sprints`,
			{ startDate: "2026-01-01", endDate: "2099-01-01" },
			201,
		)
	).id as number;
const start = () => post(`/tracker/sprints/${sprint}/start`, { version: 1 });
const taskIn = (sprintId: number, title = "Task"): Promise<Item> =>
	h.task(title, { projectId: h.project, sprintId });
const looseIn = async (sprintId: number, title = "Loose") => {
	const task = await h.unplacedTask(title);
	await q(
		"UPDATE cards SET sprint_id = $2, sprint_position = 1 WHERE id = $1",
		[task.id, sprintId],
	);
	return task;
};
const place = (key: string, version: number, sprintId: number | null) =>
	h.patch(`/work-items/${key}/sprint`, { version, sprintId });
const setStatus = async (key: string, slot: string, extra: object = {}) =>
	h.patch(`/work-items/${key}`, { statusId: await h.statusId(slot), ...extra });
const move = (id: number, toColumnId: number) =>
	h.post(`/cards/${id}/move`, { toColumnId, index: 0 });
const remove = (path: string) => request(h.app).delete(h.at(path));

type Entry = {
	kind: string;
	title: string;
	key: string;
	actor_id: number | null;
	created_at: Date;
};
const log = (): Promise<Entry[]> =>
	q(
		`SELECT kind, title, workspace_name || '-' || key_number AS key, actor_id,
			created_at
		 FROM tracker_sprint_events WHERE sprint_id = ANY($1) ORDER BY id`,
		[[sprint, planned]],
	) as Promise<Entry[]>;
/** What was logged since the sprint started, as [kind, title, actor]. */
const changes = async () =>
	(await log())
		.filter((entry) => entry.kind !== "in_scope")
		.map(({ kind, title, actor_id }) => [kind, title, actor_id]);
const sprintOf = async (id: number) =>
	(await q("SELECT sprint_id FROM cards WHERE id = $1", [id]))[0]?.sprint_id;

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
	planned = await plan();
	mockPublishEvent.mockReset().mockResolvedValue(undefined);
});

afterAll(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await dropCollabWorkspaces(BASE);
	await q("DELETE FROM users WHERE id = $1", [PLAIN.id]);
	await pool.end();
});

describe.skipIf(!process.env.RUN_INTEGRATION)("the log of a sprint", () => {
	it("holds the original scope and ignores what came before (S3.1, S3.4)", async () => {
		const [a, b, c] = [
			await taskIn(sprint, "A"),
			await looseIn(sprint, "B"),
			await taskIn(sprint, "C"),
		];
		await setStatus(c.key, "done");
		await move(a.id, doing);
		expect(await log()).toEqual([]);
		const { startedAt } = await start();
		expect(await log()).toEqual(
			[b, a].map(({ title, key }) => ({
				kind: "in_scope",
				title,
				key: key.replace("CW", "Collab WS"),
				actor_id: h.fx.member.id,
				created_at: expect.any(Date),
			})),
		);
		for (const { created_at } of await log()) {
			expect(created_at.getTime()).toBeGreaterThanOrEqual(
				Date.parse(startedAt),
			);
		}
	});

	it("holds who added and took out a Task, and when (S3.7)", async () => {
		const task = await h.task("Task");
		await start();
		Object.assign(currentUser, PLAIN);
		const from = Date.now() - 5_000;
		expect((await place(task.key, 1, sprint)).status).toBe(200);
		await taskIn(sprint, "New");
		expect((await place(task.key, 2, planned)).status).toBe(200);
		// Ordering inside the sprint is no change of it.
		const [a, b] = [await taskIn(sprint, "A"), await taskIn(sprint, "B")];
		await h.patch(`/work-items/${b.key}/sprint`, {
			version: 1,
			sprintId: sprint,
			afterKey: a.key,
		});
		expect(await changes()).toEqual([
			["added", "Task", PLAIN.id],
			["added", "New", PLAIN.id],
			["removed", "Task", PLAIN.id],
			["added", "A", PLAIN.id],
			["added", "B", PLAIN.id],
		]);
		for (const { created_at } of await log()) {
			expect(created_at.getTime()).toBeGreaterThan(from);
		}
	});

	it("takes a completed Task out only at its current version (S3.7b)", async () => {
		const task = await taskIn(sprint);
		await start();
		const { version } = await h.item(task.key);
		await move(task.id, done);
		const stale = await place(task.key, version, null);
		expect(stale.status).toBe(409);
		expect(stale.body.code).toBe("version_conflict");
		expect(await changes()).toEqual([["completed", "Task", h.fx.member.id]]);
		await place(task.key, version + 1, null);
		expect((await changes()).at(-1)).toEqual([
			"removed",
			"Task",
			h.fx.member.id,
		]);
	});

	describe("on a status change (S3.8)", () => {
		const paths: [string, () => Promise<Item>, (task: Item) => unknown[]][] = [
			[
				"a Board move",
				() => taskIn(sprint),
				(t) => [() => move(t.id, done), () => move(t.id, doing)],
			],
			[
				"a status edit of a Board Task",
				() => taskIn(sprint),
				(t) => [
					() => setStatus(t.key, "done"),
					() => setStatus(t.key, "in_progress"),
				],
			],
			[
				"a status edit of an unplaced Task",
				() => looseIn(sprint, "Task"),
				(t) => [() => setStatus(t.key, "done"), () => setStatus(t.key, "todo")],
			],
			[
				"an edit of an unplaced Task",
				() => looseIn(sprint, "Task"),
				(t) => [
					() => setStatus(t.key, "done", { description: "x" }),
					() => setStatus(t.key, "todo", { description: "y" }),
				],
			],
			[
				"a column settings change",
				async () => {
					const task = await taskIn(sprint);
					await move(task.id, doing);
					return task;
				},
				() => [
					() => h.patch(`/columns/${doing}`, { isDone: true }),
					// Done moves back, as the only Done column cannot be unmarked (#472).
					() => h.patch(`/columns/${done}`, { isDone: true }),
				],
			],
		];
		it.each(paths)("logs %s and keeps the Task", async (_name, make, steps) => {
			const task = await make();
			await start();
			for (const step of steps(task)) {
				const res = await (step as () => Promise<request.Response>)();
				expect(res.status).toBe(200);
			}
			expect(await changes()).toEqual([
				["completed", "Task", h.fx.member.id],
				["reopened", "Task", h.fx.member.id],
			]);
			expect(await sprintOf(task.id)).toBe(sprint);
		});

		it("holds who changed a Task's state, and when", async () => {
			const task = await taskIn(sprint);
			const child = await h.subtask(task.key);
			await start();
			Object.assign(currentUser, PLAIN);
			const ancestors = async () => ({
				reopenAncestors: [
					{ id: task.id, version: (await h.stored(task.id)).version },
				],
			});
			// The database's clock, as the log uses it.
			const now = async () =>
				(await q("SELECT clock_timestamp() AS now"))[0].now as Date;
			const steps: [string, () => Promise<request.Response>][] = [
				["canceled", () => setStatus(task.key, "canceled")],
				["reopened", () => setStatus(task.key, "backlog")],
				["completed", () => setStatus(task.key, "done")],
				[
					"reopened",
					async () => setStatus(child.key, "backlog", await ancestors()),
				],
				["completed", () => setStatus(task.key, "done")],
				[
					"reopened",
					async () =>
						h.createSubtask(task.key, {
							title: "Second",
							...(await ancestors()),
						}),
				],
			];
			for (const [index, [kind, step]] of steps.entries()) {
				if (kind === "completed") await setStatus(child.key, "done");
				const from = await now();
				const res = await step();
				expect(res.body.error).toBeUndefined();
				expect(res.status).toBeLessThan(300);
				const to = await now();
				const entries = (await log()).filter((e) => e.kind !== "in_scope");
				expect(entries).toHaveLength(index + 1);
				const last = entries[index];
				expect(last).toMatchObject({ kind, actor_id: PLAIN.id });
				expect(last.created_at.getTime()).toBeGreaterThanOrEqual(
					from.getTime(),
				);
				expect(last.created_at.getTime()).toBeLessThanOrEqual(to.getTime());
			}
			expect(await sprintOf(task.id)).toBe(sprint);
		});

		it("logs My Work's Done, on the Board and unplaced", async () => {
			const tasks = [await taskIn(sprint, "Board"), await looseIn(sprint)];
			await start();
			for (const [index, task] of tasks.entries()) {
				await q(
					"INSERT INTO card_assignees (card_id, user_id) VALUES ($1, $2)",
					[task.id, h.fx.member.id],
				);
				const source = index === 0 ? "board" : "tracker";
				const { version } = await h.item(task.key);
				const res = await request(h.app)
					.post(`/api/my-work/${BASE}/${source}/${task.key}/done`)
					.send({ version });
				expect(res.body.error).toBeUndefined();
				expect(res.status).toBe(200);
			}
			expect(await changes()).toEqual([
				["completed", "Board", h.fx.member.id],
				["completed", "Loose", h.fx.member.id],
			]);
		});

		it("logs a cancel, a cancel of a completed Task, and no step between open ones", async () => {
			const task = await looseIn(sprint);
			await start();
			for (const slot of [
				"in_progress",
				"canceled",
				"todo",
				"done",
				"canceled",
			]) {
				expect((await setStatus(task.key, slot)).status).toBe(200);
			}
			expect((await changes()).map(([kind]) => kind)).toEqual([
				"canceled",
				"reopened",
				"completed",
				"canceled",
			]);
			expect(await sprintOf(task.id)).toBe(sprint);
		});

		it("logs a Task that a new or reopened Subtask reopens", async () => {
			const task = await taskIn(sprint);
			const child = await h.subtask(task.key);
			await start();
			const finish = async () => {
				await move(child.id, done);
				expect((await move(task.id, done)).status).toBe(200);
				const { version } = await h.stored(task.id);
				return { reopenAncestors: [{ id: task.id, version }] };
			};
			const moved = await h.post(`/cards/${child.id}/move`, {
				toColumnId: doing,
				index: 0,
				...(await finish()),
			});
			expect(moved.status).toBe(200);
			const created = await h.createSubtask(task.key, {
				title: "Second",
				...(await finish()),
			});
			expect(created.status).toBe(201);
			expect((await changes()).map(([kind]) => kind)).toEqual([
				"completed",
				"reopened",
				"completed",
				"reopened",
			]);
			expect(await sprintOf(task.id)).toBe(sprint);
		});
	});

	describe("on a departure (S3.9)", () => {
		const departures: [
			string,
			(sprintId: number) => Promise<Item>,
			(task: Item) => Promise<request.Response>,
		][] = [
			[
				"Board edit",
				(id) => taskIn(id),
				(t) => h.confirmedPatch(`/cards/${t.id}`, { projectId: null }),
			],
			["Board delete", (id) => taskIn(id), (t) => remove(`/cards/${t.id}`)],
			[
				"Tracker edit",
				(id) => looseIn(id, "Task"),
				(t) => h.confirmedPatch(`/work-items/${t.key}`, { projectId: null }),
			],
			[
				"Tracker edit that also completes it",
				(id) => looseIn(id, "Task"),
				async (t) =>
					h.confirmedPatch(`/work-items/${t.key}`, {
						statusId: await h.statusId("done"),
						projectId: null,
					}),
			],
			[
				"Tracker delete",
				(id) => looseIn(id, "Task"),
				(t) => remove(`/tracker/items/${t.key}`),
			],
			[
				"column deletion",
				async (id) => {
					const task = await taskIn(id);
					await move(task.id, doing);
					return task;
				},
				() => deleteColumnAndCards(h.app, h.at(`/columns/${doing}`)),
			],
		];
		it.each(
			departures,
		)("logs a %s with its actor", async (_name, make, leave) => {
			const task = await make(sprint);
			await start();
			Object.assign(currentUser, PLAIN);
			expect((await leave(task)).status).toBeLessThan(300);
			expect(await changes()).toEqual([["removed", "Task", PLAIN.id]]);
			expect((await sprintOf(task.id)) ?? null).toBeNull();
		});

		it.each(
			departures,
		)("logs no %s of a planned sprint", async (_name, make, leave) => {
			await start();
			const task = await make(planned);
			expect((await leave(task)).status).toBeLessThan(300);
			expect(await changes()).toEqual([]);
			expect((await sprintOf(task.id)) ?? null).toBeNull();
		});
	});

	it("rolls back with the change and never leaks an actor", async () => {
		const task = await taskIn(sprint);
		await start();
		const doneId = await h.statusId("done");
		const client = await pool.connect();
		try {
			await client.query("BEGIN");
			await client.query("SELECT set_config('camel.actor_id', $1, true)", [
				String(PLAIN.id),
			]);
			await client.query("UPDATE cards SET status_id = $2 WHERE id = $1", [
				task.id,
				doneId,
			]);
			await client.query("ROLLBACK");
			expect(await changes()).toEqual([]);
			// The same connection, without an actor.
			await client.query("UPDATE cards SET status_id = $2 WHERE id = $1", [
				task.id,
				doneId,
			]);
		} finally {
			client.release();
		}
		expect(await changes()).toEqual([["completed", "Task", null]]);
	});

	it("decides on the state after a status change that starts first", async () => {
		const task = await taskIn(sprint);
		const doneId = await h.statusId("done");
		const res = await during(
			[["UPDATE cards SET status_id = $2 WHERE id = $1", [task.id, doneId]]],
			() => h.post(`/tracker/sprints/${sprint}/start`, { version: 1 }),
			{ waits: false },
		);
		expect(res.status).toBe(200);
		expect(await log()).toEqual([]);
	});

	it("keeps the log without its actor's account", async () => {
		const task = await taskIn(sprint);
		await start();
		Object.assign(currentUser, PLAIN);
		await move(task.id, done);
		await q("DELETE FROM card_events WHERE actor_id = $1", [PLAIN.id]);
		await q("DELETE FROM users WHERE id = $1", [PLAIN.id]);
		expect(await changes()).toEqual([["completed", "Task", null]]);
	});

	it("never blocks deleting a project row or a workspace", async () => {
		const fill = async () => {
			await taskIn(sprint, "Placed");
			await looseIn(sprint);
			await start();
		};
		await fill();
		await q("DELETE FROM tracker_projects WHERE id = $1", [h.project]);
		expect(await log()).toEqual([]);
		await h.reset();
		await q(
			"UPDATE tracker_projects SET sprints_enabled = true WHERE id = $1",
			[h.project],
		);
		sprint = await plan();
		await fill();
		await q("DELETE FROM workspaces WHERE id = $1", [BASE]);
		expect(await log()).toEqual([]);
	});
});
