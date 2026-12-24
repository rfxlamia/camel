// #409: putting a Task into a sprint and ordering it there, as any member.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-task-sprints.integration.test.ts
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
import {
	createReopeningChecks,
	createSubtaskHarness,
	during,
	type Item,
	q,
} from "./subtask-harness.test-support.js";

const BASE = 2620;
const h = createSubtaskHarness(BASE, currentUser);
const { keeps } = createReopeningChecks(h, mockPublishEvent);
const PLAIN = { id: BASE * 10 + 5, username: "sprinter", displayName: "Pia" };
type Planned = Item & {
	sprintId: number | null;
	sprintPosition: number | null;
};

let sprint: number;
let nextNumber: number;
let nextKey: number;

async function insertSprint(
	project = h.project,
	{ started = false, ended = false } = {},
) {
	nextNumber += 1;
	const [row] = await q(
		`INSERT INTO tracker_sprints
		   (project_id, number, name, start_date, end_date, started_at, ended_at)
		 VALUES ($1, $2, $3, '2026-12-01', '2026-12-14', $4, $5) RETURNING id`,
		[
			project,
			nextNumber,
			`Sprint ${nextNumber}`,
			started ? "2026-12-01T08:00:00Z" : null,
			ended ? "2026-12-14T08:00:00Z" : null,
		],
	);
	return row.id as number;
}
const unplaced = (title: string) => h.unplacedTask(title, (nextKey += 1));
const place = (item: Item, body: object) =>
	h.patch(`/work-items/${item.key}/sprint`, body);
/** Moves at the Task's stored version and expects success. */
async function put(
	item: Item,
	sprintId: number | null,
	neighbors: { beforeKey?: string; afterKey?: string } = {},
): Promise<Planned> {
	const { version } = await h.stored(item.id);
	const res = await place(item, { version, sprintId, ...neighbors });
	expect(res.body).toMatchObject({ key: item.key, sprintId });
	expect(res.status).toBe(200);
	return res.body as Planned;
}
/** Keys in a sprint, or in "No sprint", as Planning orders them. */
const order = async (sprintId: number | null) =>
	(
		await q(
			`SELECT key_number FROM cards
			 WHERE project_id = $1 AND item_type = 'task' AND deleted_at IS NULL
			   AND sprint_id IS NOT DISTINCT FROM $2
			 ORDER BY sprint_position NULLS LAST, id`,
			[h.project, sprintId],
		)
	).map((row) => `CW-${row.key_number}`);
/** What planning must never change. */
const work = () =>
	q(
		`SELECT id, status_id, column_id, position, plan_position, phase_id, epic_id
		 FROM cards WHERE workspace_id = $1 ORDER BY id`,
		[h.fx.workspaceId],
	);
const release = (id: number, position: number | null) =>
	q("UPDATE cards SET sprint_position = $2 WHERE id = $1", [id, position]);

beforeEach(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await h.reset();
	nextNumber = 0;
	nextKey = 9000;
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
	sprint = await insertSprint();
	Object.assign(currentUser, PLAIN);
	mockPublishEvent.mockReset().mockResolvedValue(undefined);
});

afterAll(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await dropCollabWorkspaces(BASE);
	await q("DELETE FROM users WHERE id = $1", [PLAIN.id]);
	await pool.end();
});

describe.skipIf(!process.env.RUN_INTEGRATION)("planning a Task", () => {
	it.each([
		["with a column", () => h.task("One")],
		["without a column", () => unplaced("One")],
	])("moves a Task %s between sprints and nothing else (S2.2, S2.9)", async (_name, make) => {
		const task = await make();
		const second = await insertSprint();
		const before = await work();
		const joined = await put(task, sprint);
		expect(joined.version).toBe(task.version + 1);
		await put(task, second);
		expect(await order(sprint)).toEqual([]);
		expect(await order(second)).toEqual([task.key]);
		const out = await put(task, null);
		expect(out).toMatchObject({ sprintId: null, sprintPosition: null });
		expect(await work()).toEqual(before);

		const events = (await h.events(task.id)).slice(-3);
		expect(
			events.map((e) => [
				e.event_type,
				e.actor_id,
				e.payload.changed,
				e.payload.sprintName,
			]),
		).toEqual(
			["Sprint 1", "Sprint 2", null].map((name) => [
				task.columnId == null ? "tracker_item_updated" : "update",
				PLAIN.id,
				["sprint"],
				name,
			]),
		);
		expect(mockPublishEvent.mock.lastCall).toEqual([
			h.fx.workspaceId,
			{
				...(task.columnId == null
					? { type: "tracker.updated", trackerItemId: task.id }
					: { type: "card.updated", cardId: task.id }),
				actor: expect.objectContaining({ id: PLAIN.id }),
				payload: { key: task.key },
			},
		]);
	});

	it("orders Tasks in a sprint (S2.3)", async () => {
		const a = await h.task("A");
		const b = await unplaced("B");
		const c = await h.task("C");
		for (const task of [a, b, c]) await put(task, sprint);
		expect(await order(sprint)).toEqual([a.key, b.key, c.key]);
		const before = await work();
		await put(c, sprint, { beforeKey: a.key, afterKey: b.key });
		expect(await order(sprint)).toEqual([a.key, c.key, b.key]);
		await put(b, sprint, { afterKey: a.key });
		expect(await order(sprint)).toEqual([b.key, a.key, c.key]);
		await put(b, sprint, { beforeKey: c.key });
		expect(await order(sprint)).toEqual([a.key, c.key, b.key]);
		expect(await work()).toEqual(before);
		expect((await h.events(b.id)).at(-1)?.payload.changed).toEqual([
			"sprint_position",
		]);
	});

	it("respaces Tasks that are too close", async () => {
		const [a, b, c] = [await h.task("A"), await h.task("B"), await h.task("C")];
		for (const task of [a, b, c]) await put(task, sprint);
		await release(b.id, 1024);
		mockPublishEvent.mockClear();
		await put(c, sprint, { beforeKey: a.key, afterKey: b.key });
		expect(await order(sprint)).toEqual([a.key, c.key, b.key]);
		expect(mockPublishEvent.mock.lastCall?.[1].payload).toEqual({
			key: c.key,
			rebalanced: true,
		});
	});

	it('orders "No sprint", where unordered Tasks come last', async () => {
		const [a, b, c] = [
			await h.task("A"),
			await unplaced("B"),
			await h.task("C"),
		];
		// Planning leaves completed Tasks out, so they are no obstacle between two.
		const finished = await h.task("Finished");
		await h.setSlot(finished.id, "done");
		const late = await h.task("Late");
		await put(c, null, { afterKey: a.key });
		expect((await order(null)).slice(0, 3)).toEqual([c.key, a.key, b.key]);
		await put(a, null, { beforeKey: b.key, afterKey: late.key });
		expect((await order(null)).filter((key) => key !== finished.key)).toEqual([
			c.key,
			b.key,
			a.key,
			late.key,
		]);
		const newest = await h.task("Newest");
		expect((await order(null)).at(-1)).toBe(newest.key);
	});

	it("keeps a completed Task in its sprint, but lets none join (S2.4, S2.6)", async () => {
		const running = await insertSprint(h.project, { started: true });
		const [a, b] = [await h.task("A"), await h.task("B")];
		await put(a, running);
		await put(b, running);
		for (const slot of ["done", "canceled"]) {
			await h.setSlot(b.id, slot);
			await put(b, running, { afterKey: a.key });
			expect(await order(running)).toEqual([b.key, a.key]);
			const { version } = await h.stored(b.id);
			await keeps(() => place(b, { version, sprintId: sprint }), 400, {
				error: "Reopen this task before adding it to a sprint.",
			});
			await put(b, running, { beforeKey: a.key });
		}
		await put(b, null);
		const { version } = await h.stored(b.id);
		await keeps(() => place(b, { version, sprintId: running }), 400, {});
	});

	it("refuses anything that is not a Task of the sprint's project (S2.4, S2.5)", async () => {
		Object.assign(currentUser, h.fx.member);
		const epic = await h.epic();
		const parent = await h.task("Parent");
		const child = await h.subtask(parent.key);
		const other = await h.insertProject("Other");
		await q(
			"UPDATE tracker_projects SET sprints_enabled = true WHERE id = $1",
			[other],
		);
		const loose = await h.task("Loose", {});
		const elsewhere = await h.task("Elsewhere", { projectId: other });
		// Everyone may plan Tasks, so the refusals are not about the role.
		Object.assign(currentUser, PLAIN);
		for (const item of [epic, child]) {
			await keeps(
				() => place(item as Item, { version: 1, sprintId: sprint }),
				400,
				{
					error: "Only a Task can be in a sprint. A Subtask follows its Task.",
				},
			);
		}
		await keeps(() => place(loose, { version: 1, sprintId: sprint }), 400, {
			error: "Add this task to a project before planning it.",
		});
		await keeps(() => place(elsewhere, { version: 1, sprintId: sprint }), 400, {
			error: "Choose a sprint from this task's project.",
		});
		const created = { title: "New", sprintId: sprint };
		await keeps(() => h.createSubtask(parent.key, created), 400, {});
		await keeps(
			() => h.post(`/tracker/projects/${h.project}/epics`, created),
			400,
			{},
		);
	});

	it("refuses missing Tasks and sprints, and those of others", async () => {
		const task = await h.task("Task");
		const foreignProject = await h.insertProject(
			"Theirs",
			h.fx.foreignWorkspaceId,
		);
		const foreign = await insertSprint(foreignProject);
		const gone = await insertSprint();
		await q(
			"UPDATE tracker_sprints SET started_at = NULL, deleted_at = now() WHERE id = $1",
			[gone],
		);
		for (const sprintId of [foreign, gone, 2147483647]) {
			await keeps(() => place(task, { version: 1, sprintId }), 404, {});
		}
		await keeps(
			() =>
				h.patch("/work-items/CW-99999/sprint", {
					version: 1,
					sprintId: sprint,
				}),
			404,
			{},
		);
		const [board] = await q(
			`INSERT INTO agent_boards (workspace_id, user_id, original_intent)
			 VALUES ($1, $2, 'x') RETURNING id`,
			[h.fx.workspaceId, h.fx.member.id],
		);
		await q(
			`WITH col AS (INSERT INTO columns (title, position, workspace_id, board_id)
			   VALUES ('Agent', 1000, $2, $3) RETURNING id)
			 UPDATE cards SET column_id = col.id FROM col WHERE cards.id = $1`,
			[task.id, h.fx.workspaceId, board.id],
		);
		await keeps(() => place(task, { version: 1, sprintId: sprint }), 404, {});
		await q("DELETE FROM agent_boards WHERE id = $1", [board.id]);
	});

	it("refuses bad bodies and neighbors", async () => {
		const [a, b, c, out] = [
			await h.task("A"),
			await h.task("B"),
			await h.task("C"),
			await h.task("Out"),
		];
		for (const task of [a, b, c]) await put(task, sprint);
		const good = { version: 2, sprintId: sprint };
		for (const body of [
			{ sprintId: sprint },
			{ version: 2 },
			{ ...good, sprintId: "1" },
			{ ...good, sprintId: 0 },
			{ ...good, sprintId: 2147483648 },
			{ ...good, beforeKey: 5 },
			{ ...good, beforeKey: "nonsense" },
			{ ...good, title: "x" },
			{ ...good, beforeKey: out.key },
			{ ...good, beforeKey: b.key, afterKey: a.key },
		]) {
			await keeps(() => place(c, body), 400, {});
		}
	});

	it("refuses while planning is off or the sprint has ended (S1.10, S4.8)", async () => {
		const task = await h.task("Task");
		const { version } = await put(task, sprint);
		const neighbor = await h.task("Neighbor");
		await put(neighbor, sprint);
		const ended = await insertSprint(h.project, { started: true, ended: true });
		const another = await insertSprint();
		await keeps(() => place(task, { version, sprintId: ended }), 409, {
			code: "sprint_ended",
		});
		await q(
			"UPDATE tracker_projects SET sprints_enabled = false WHERE id = $1",
			[h.project],
		);
		for (const body of [
			{ sprintId: sprint },
			{ sprintId: another },
			{ sprintId: sprint, beforeKey: neighbor.key },
			{ sprintId: null },
			{ sprintId: null, beforeKey: task.key },
		]) {
			await keeps(() => place(task, { version, ...body }), 409, {
				code: "sprints_off",
			});
		}
		await q(
			"UPDATE tracker_projects SET sprints_enabled = true WHERE id = $1",
			[h.project],
		);
		// Ending clears it (C7); until then nothing may move a Task out.
		await q("UPDATE cards SET sprint_id = $2 WHERE id = $1", [task.id, ended]);
		await keeps(() => place(task, { version, sprintId: null }), 409, {
			code: "sprint_ended",
		});
	});

	it("writes nothing when nothing changes", async () => {
		const task = await h.task("Task");
		const { version } = await put(task, sprint);
		await keeps(() => place(task, { version, sprintId: sprint }), 200, {
			version,
		});
	});

	it("keeps the first of two moves of one Task (S2.7)", async () => {
		const task = await h.task("Task");
		const second = await insertSprint();
		const both = await Promise.all(
			[sprint, second].map((sprintId) => place(task, { version: 1, sprintId })),
		);
		expect(both.map((res) => res.status).sort()).toEqual([200, 409]);
		expect(both.find((res) => res.status === 409)?.body.code).toBe(
			"version_conflict",
		);
		const kept = both.find((res) => res.status === 200)?.body.sprintId;
		expect(((await h.item(task.key)) as Planned).sprintId).toBe(kept);
	});

	it.each([
		["a sprint", () => sprint],
		["No sprint", () => null],
	])("gives Tasks that join %s at once places of their own", async (_name, target) => {
		const tasks = [];
		for (const title of ["A", "B", "C", "D"]) tasks.push(await h.task(title));
		const [first, ...rest] = tasks;
		await put(first, target(), {
			...(target() ? {} : { afterKey: rest[0].key }),
		});
		const all = await Promise.all(
			rest.map((task) =>
				place(task, { version: 1, sprintId: target(), beforeKey: first.key }),
			),
		);
		expect(all.map((res) => res.status)).toEqual([200, 200, 200]);
		const positions = await q(
			"SELECT DISTINCT sprint_position FROM cards WHERE project_id = $1 AND sprint_position IS NOT NULL",
			[h.project],
		);
		expect(positions).toHaveLength(4);
	});

	it("never leaves a Task in a sprint that is deleted meanwhile", async () => {
		const task = await h.task("Task");
		const res = await during(
			[
				[
					"UPDATE tracker_sprints SET deleted_at = now() WHERE id = $1",
					[sprint],
				],
			],
			() => place(task, { version: 1, sprintId: sprint }),
		);
		expect(res.status).toBe(404);
		expect(await order(null)).toEqual([task.key]);
	});

	it("moves a Task that a deleted sprint released meanwhile", async () => {
		const task = await h.task("Task");
		const { version } = await put(task, sprint);
		const second = await insertSprint();
		const res = await during(
			[
				[
					"UPDATE tracker_sprints SET deleted_at = now() WHERE id = $1",
					[sprint],
				],
				[
					"UPDATE cards SET sprint_id = NULL, sprint_position = NULL WHERE sprint_id = $1",
					[sprint],
				],
			],
			() => place(task, { version, sprintId: second }),
		);
		expect(res.status).toBe(200);
		expect(await order(second)).toEqual([task.key]);
	});

	it("waits for a writer that holds another Task while respacing", async () => {
		const [a, b, c] = [await h.task("A"), await h.task("B"), await h.task("C")];
		for (const task of [a, b, c]) await put(task, sprint);
		await release(b.id, 1024);
		const res = await during(
			[["SELECT 1 FROM cards WHERE id = $1 FOR UPDATE", [b.id]]],
			() =>
				place(c, {
					version: 2,
					sprintId: sprint,
					beforeKey: a.key,
					afterKey: b.key,
				}),
			{ waits: false },
		);
		expect(res.status).toBe(200);
		expect(await order(sprint)).toEqual([a.key, c.key, b.key]);
	});
});
