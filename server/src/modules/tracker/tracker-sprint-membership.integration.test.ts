// #409: which sprint a Task and its Subtasks are in, and what takes it out.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-sprint-membership.integration.test.ts
import { readFileSync } from "node:fs";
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
	createSubtaskHarness,
	during,
	type Item,
	q,
} from "./subtask-harness.test-support.js";

const BASE = 2610;
const h = createSubtaskHarness(BASE, currentUser);
let sprint: number;
let placed: Item;
let unplaced: Item;

async function insertSprint(number = 1, project = h.project) {
	const [row] = await q(
		`INSERT INTO tracker_sprints (project_id, number, name)
		 VALUES ($1, $2, $3) RETURNING id`,
		[project, number, `Sprint ${number}`],
	);
	return row.id as number;
}
const assign = (
	id: number,
	position = 1024,
	sprintId: number | null = sprint,
) =>
	q("UPDATE cards SET sprint_id = $2, sprint_position = $3 WHERE id = $1", [
		id,
		sprintId,
		position,
	]);
const sprintOf = async (id: number) =>
	(
		await q("SELECT sprint_id, sprint_position FROM cards WHERE id = $1", [id])
	)[0];
const IN_SPRINT = () => ({ sprint_id: sprint, sprint_position: 1024 });
const OUT = { sprint_id: null, sprint_position: null };
const setPlanning = (enabled: boolean) =>
	q("UPDATE tracker_projects SET sprints_enabled = $2 WHERE id = $1", [
		h.project,
		enabled,
	]);
const remove = (path: string, body: object) =>
	request(h.app).delete(h.at(path)).send(body);
/** The fields a sprint must never change. */
const untouched = async (id: number) =>
	(
		await q(
			`SELECT status_id, column_id, position, plan_position, version
			 FROM cards WHERE id = $1`,
			[id],
		)
	)[0];
async function agentColumn() {
	const [board] = await q(
		`INSERT INTO agent_boards (workspace_id, user_id, original_intent)
		 VALUES ($1, $2, 'x') RETURNING id`,
		[h.fx.workspaceId, h.fx.member.id],
	);
	const [column] = await q(
		`INSERT INTO columns (title, position, workspace_id, board_id)
		 VALUES ('Agent', 1000, $1, $2) RETURNING id`,
		[h.fx.workspaceId, board.id],
	);
	return { board: board.id as number, column: column.id as number };
}

beforeEach(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await h.reset();
	await setPlanning(true);
	sprint = await insertSprint();
	placed = await h.task("Placed");
	unplaced = await h.unplacedTask();
	await assign(placed.id);
	await assign(unplaced.id);
	mockPublishEvent.mockReset().mockResolvedValue(undefined);
});

afterAll(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await dropCollabWorkspaces(BASE);
	await pool.end();
});

describe.skipIf(!process.env.RUN_INTEGRATION)("a Task's sprint", () => {
	it("is reported by the Task and its Subtasks, and hidden while planning is off", async () => {
		const child = await h.subtask(placed.key);
		await q("UPDATE cards SET column_id = $2 WHERE id = $1", [
			child.id,
			placed.columnId,
		]);
		const read = async () => {
			const list = (await h.get("/work-items")).body as any[];
			const board = (await h.get("/board?subtasks=1")).body.columns.flatMap(
				(column: any) => column.cards,
			) as any[];
			return [
				(await h.item(placed.key)) as any,
				(await h.item(unplaced.key)) as any,
				(await h.item(child.key)) as any,
				((await h.listSubtasks(placed.key)) as any)[0],
				list.find((item) => item.id === placed.id),
				board.find((card) => card.id === placed.id),
				board.find((card) => card.id === child.id),
			].map((item) => item.sprintId);
		};
		expect(await read()).toEqual(Array(7).fill(sprint));
		expect((await h.item(placed.key)) as any).toMatchObject({
			sprintPosition: 1024,
		});
		await setPlanning(false);
		expect(await read()).toEqual(Array(7).fill(null));
		await setPlanning(true);
		expect(await read()).toEqual(Array(7).fill(sprint));
	});

	it("ends when the Task leaves its project", async () => {
		const other = await h.insertProject("Other");
		const boardTask = await h.stored(placed.id);
		const keep = await h.patch(`/cards/${placed.id}`, {
			version: boardTask.version,
			projectId: h.project,
			title: "Renamed",
		});
		expect(keep.status).toBe(200);
		expect(await sprintOf(placed.id)).toEqual(IN_SPRINT());
		const moved = await h.confirmedPatch(`/cards/${placed.id}`, {
			version: keep.body.version,
			projectId: other,
		});
		expect(moved.status).toBe(200);
		expect(await sprintOf(placed.id)).toEqual(OUT);

		const left = await h.confirmedPatch(`/work-items/${unplaced.key}`, {
			version: unplaced.version,
			projectId: null,
		});
		expect(left.status).toBe(200);
		expect(await sprintOf(unplaced.id)).toEqual(OUT);
	});

	it("ends when the Task is deleted", async () => {
		const { version } = await h.stored(placed.id);
		expect(
			(await remove(`/cards/${placed.id}`, { version })).status,
		).toBeLessThan(300);
		expect(
			(
				await remove(`/work-items/${unplaced.key}`, {
					version: unplaced.version,
				})
			).status,
		).toBeLessThan(300);
		for (const { id } of [placed, unplaced]) {
			expect((await h.stored(id)).deleted_at).not.toBeNull();
			expect(await sprintOf(id)).toEqual(OUT);
		}
	});

	it("ends on an agent board and stays on a workspace column", async () => {
		const column = await h.insertColumn("Doing");
		const agent = await agentColumn();
		const move = async (toColumnId: number) =>
			q("UPDATE cards SET column_id = $2 WHERE id = $1", [
				placed.id,
				toColumnId,
			]);
		await move(column);
		expect(await sprintOf(placed.id)).toEqual(IN_SPRINT());
		await move(agent.column);
		expect(await sprintOf(placed.id)).toEqual(OUT);
		await q("DELETE FROM agent_boards WHERE id = $1", [agent.board]);
	});

	it("ends when the project is deleted (S9.2)", async () => {
		const res = await remove(`/tracker/projects/${h.project}`, {});
		expect(res.status).toBeLessThan(300);
		expect(await sprintOf(placed.id)).toEqual(OUT);
		expect(await sprintOf(unplaced.id)).toEqual(OUT);
		const path = `/tracker/sprints/${sprint}`;
		for (const answer of [
			h.get(`/tracker/projects/${h.project}/sprints`),
			h.get(`${path}/history`),
			h.patch(path, { version: 1, goal: "Late" }),
			h.post(`${path}/start`, { version: 1 }),
			h.post(`${path}/end`, { version: 1, moveTo: null }),
			remove(path, { version: 1 }),
		])
			expect((await answer).status).toBe(404);
	});

	it("ends when the sprint is deleted, and nothing else changes (S1.6)", async () => {
		const third = await h.task("Third");
		await assign(third.id, 2048);
		const tasks = [placed, unplaced, third];
		const before = await Promise.all(tasks.map(({ id }) => untouched(id)));
		// Another writer holds one of the Tasks for a moment.
		const res = await during(
			[["SELECT 1 FROM cards WHERE id = $1 FOR UPDATE", [third.id]]],
			async () =>
				remove(`/tracker/sprints/${sprint}`, { version: 1 }).then((r) => r),
			{ waits: false },
		);
		expect(res.status).toBe(204);
		for (const { id } of tasks) expect(await sprintOf(id)).toEqual(OUT);
		expect(await Promise.all(tasks.map(({ id }) => untouched(id)))).toEqual(
			before,
		);
		const [event] = await q(
			`SELECT payload FROM card_events
			 WHERE workspace_id = $1 AND event_type = 'tracker_sprint_deleted'`,
			[h.fx.workspaceId],
		);
		expect(event.payload).toMatchObject({ sprintId: sprint, released: 3 });
	});

	it("never blocks deleting a column, a project row or a workspace", async () => {
		await q("DELETE FROM columns WHERE id = $1", [
			(await h.stored(placed.id)).column_id,
		]);
		expect(await h.stored(placed.id)).toBeUndefined();
		const again = await h.unplacedTask("Again", 9002);
		await assign(again.id);
		await q("DELETE FROM tracker_projects WHERE id = $1", [h.project]);
		expect(await sprintOf(again.id)).toEqual(OUT);

		await h.reset();
		sprint = await insertSprint();
		placed = await h.task("Placed");
		unplaced = await h.unplacedTask();
		await assign(placed.id);
		await assign(unplaced.id);
		await q("DELETE FROM workspaces WHERE id = $1", [h.fx.workspaceId]);
		expect(await h.stored(unplaced.id)).toBeUndefined();
		expect(
			await q("SELECT 1 FROM tracker_sprints WHERE id = $1", [sprint]),
		).toEqual([]);
	});

	it("survives a second migration", async () => {
		const schema = readFileSync(
			new URL("../../db/schema.sql", import.meta.url),
			"utf8",
		);
		await pool.query(schema);
		expect(await sprintOf(placed.id)).toEqual(IN_SPRINT());
		expect(await sprintOf(unplaced.id)).toEqual(IN_SPRINT());
	});

	it("is only possible for a Task of a project", async () => {
		const epic = await h.epic();
		const child = await h.subtask(placed.key);
		const loose = await h.task("Loose", {});
		for (const id of [epic.id, child.id, loose.id]) {
			await expect(assign(id)).rejects.toMatchObject({ code: "23514" });
		}
		await expect(
			q("UPDATE cards SET sprint_position = NULL WHERE id = $1", [placed.id]),
		).rejects.toMatchObject({ code: "23514" });
		await assign(placed.id, 512, null);
		expect(await sprintOf(placed.id)).toEqual({
			sprint_id: null,
			sprint_position: 512,
		});
	});
});
