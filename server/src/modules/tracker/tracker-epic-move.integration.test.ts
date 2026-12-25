// #478: an Epic moves to another project together with its Tasks and Subtasks,
// after a confirmed preview.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-epic-move.integration.test.ts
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
import { confirmMove } from "../../lib/project-move.test-support.js";
import { createProjectMoveHarness } from "./project-move-harness.test-support.js";
import {
	createSubtaskHarness,
	type Item,
	q,
} from "./subtask-harness.test-support.js";

const BASE = 2800; // Unused by the other collab-fixture suites.
const h = createSubtaskHarness(BASE, currentUser);
const m = createProjectMoveHarness(h, mockPublishEvent);
const { asks, details, keeps, link, links, phase, set, sprint, stored } = m;

type Epic = { id: number; key: string; version: number };
let other: number;

beforeEach(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await h.reset();
	other = await h.insertProject("Release");
	mockPublishEvent.mockReset().mockResolvedValue(undefined);
});

afterAll(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await dropCollabWorkspaces(BASE);
	await pool.end();
});

const patch = (epic: Epic, body: object = {}) =>
	h.patch(`/tracker/epics/${epic.id}`, {
		version: epic.version,
		projectId: other,
		...body,
	});
const move = (epic: Epic, body: object = {}) =>
	confirmMove((sent) => patch(epic, sent), body);
const putInSprint = (item: Item, sprintId: number) =>
	m.putInSprint(item.id, sprintId);
const ref = ({ id, key, title }: Item) => ({ id, key, title });
const linkProjects = async () =>
	q(
		`SELECT predecessor_id, successor_id, project_id FROM tracker_dependencies
		 ORDER BY predecessor_id, successor_id`,
	).then((rows) =>
		rows
			.filter((row) => [h.project, other].includes(row.project_id))
			.map((r) => [r.predecessor_id, r.successor_id, r.project_id]),
	);

/**
 * An Epic with a Board Task (Subtask, phase, running sprint), a Task without a
 * column (planned sprint) and a finished one; a link inside the group, one to a
 * Task that stays, one to a deleted Task, and a deleted Task of the Epic.
 */
async function group() {
	const epic = await h.epic();
	const board = await h.task("Dark mode");
	const loose = await h.unplacedTask("Palette");
	const finished = await h.task("Research");
	const stays = await h.task("Launch page");
	const gone = await h.task("Old idea");
	const trashed = await h.task("Dropped");
	for (const { id } of [board, loose, finished, trashed])
		await set(id, "epic_id", epic.id);
	await h.setSlot(finished.id, "done");
	const sub = await h.subtask(board.key, "Colours");
	const design = await phase("Design");
	await set(board.id, "phase_id", design);
	const running = await sprint("Sprint 1", "running");
	await putInSprint(board, running);
	const planned = await sprint("Sprint 2");
	await putInSprint(loose, planned);
	await link(board, loose);
	await link(stays, board);
	await link(loose, gone);
	for (const { id } of [gone, trashed]) await set(id, "deleted_at", new Date());
	return {
		epic,
		board,
		loose,
		finished,
		stays,
		gone,
		trashed,
		sub,
		design,
		running,
		planned,
	};
}

describe.skipIf(!process.env.RUN_INTEGRATION)("a move of an Epic", () => {
	it("asks first, with everything it takes along and removes", async () => {
		const g = await group();
		const column = { id: h.fx.columnId, name: expect.any(String) };
		const res = await asks(() => patch(g.epic));
		expect(res.body.error).toBe(
			"Moving this Epic to another project needs a confirmation.",
		);
		expect(res.body.move).toEqual({
			token: expect.any(String),
			epic: { key: g.epic.key, title: "Checkout" },
			from: { id: h.project, name: "Launch" },
			to: { id: other, name: "Release" },
			tasks: [
				{
					...ref(g.board),
					column,
					phase: { id: g.design, name: "Design" },
					sprint: { id: g.running, name: "Sprint 1" },
					subtasks: [ref(g.sub)],
				},
				{
					...ref(g.loose),
					column: null,
					phase: null,
					sprint: { id: g.planned, name: "Sprint 2" },
					subtasks: [],
				},
				{
					...ref(g.finished),
					column,
					phase: null,
					sprint: null,
					subtasks: [],
				},
			],
			dependencies: [
				{ task: ref(g.board), other: ref(g.stays), direction: "blocked_by" },
			],
		});
	});

	it("takes the Tasks and Subtasks along and removes only what it listed", async () => {
		const g = await group();
		const moved = [g.board, g.loose, g.finished];
		const rows = await Promise.all(
			[...moved, g.sub, g.trashed].map(({ id }) => stored(id)),
		);
		const before = await details();
		const epicBefore = await stored(g.epic.id);
		mockPublishEvent.mockClear();
		const res = await move(g.epic);
		expect(res.body).toMatchObject({
			id: g.epic.id,
			key: g.epic.key,
			projectId: other,
			state: "planned",
			version: g.epic.version + 1,
		});
		expect(res.status).toBe(200);
		expect(await stored(g.epic.id)).toEqual({
			...epicBefore,
			project_id: other,
			version: epicBefore.version + 1,
			updated_at: expect.anything(),
		});
		const [board, loose, finished, sub, trashed] = rows;
		const gone = {
			project_id: other,
			phase_id: null,
			sprint_id: null,
			sprint_position: null,
		};
		expect(await stored(g.board.id)).toEqual({
			...board,
			...gone,
			version: board.version + 1,
		});
		expect(await stored(g.loose.id)).toEqual({
			...loose,
			...gone,
			version: loose.version + 1,
			updated_at: expect.anything(),
			plan_position: 1024,
		});
		expect(await stored(g.finished.id)).toEqual({
			...finished,
			...gone,
			version: finished.version + 1,
		});
		expect(await stored(g.sub.id)).toEqual(sub);
		expect((await h.item(g.sub.key)).projectId).toBe(other);
		expect(await stored(g.trashed.id)).toEqual({ ...trashed, epic_id: null });

		expect(await linkProjects()).toEqual([[g.board.id, g.loose.id, other]]);
		const { activity, ...rest } = await details();
		const { activity: earlier, ...kept } = before;
		expect(rest).toEqual(kept);
		expect(activity.slice(0, earlier.length)).toEqual(earlier);
		const added = activity
			.slice(earlier.length)
			.map((e) => [e.card_id, e.event_type])
			.sort(([a], [b]) => a - b);
		expect(added).toEqual([
			[g.epic.id, "tracker_epic_updated"],
			[g.board.id, "tracker_dependency_removed"],
			[g.board.id, "update"],
			[g.loose.id, "tracker_item_updated"],
			[g.finished.id, "update"],
		]);
		const eventOf = (id: number) => activity.findLast((e) => e.card_id === id);
		expect(eventOf(g.board.id).payload).toEqual({
			cardTitle: "Dark mode",
			changed: ["project", "phase"],
		});
		expect(eventOf(g.epic.id).payload).toMatchObject({
			changed: ["project"],
			projectId: other,
		});
		expect(
			await q(
				`SELECT sprint_id, card_id, actor_id FROM tracker_sprint_events
				 WHERE sprint_id = ANY($1) AND kind = 'removed'`,
				[[g.running, g.planned]],
			),
		).toEqual([
			{ sprint_id: g.running, card_id: g.board.id, actor_id: h.fx.member.id },
		]);
		expect(mockPublishEvent.mock.calls.map(([, e]) => e.type)).toEqual([
			"tracker.project.updated",
		]);
	});

	it("appends column-less Tasks in phase order, then the unphased ones", async () => {
		const epic = await h.epic();
		const late = await h.unplacedTask("Late", 9001);
		const early = await h.unplacedTask("Early", 9002);
		const none = await h.unplacedTask("No phase", 9003);
		const later = await phase("Later");
		const first = await phase("First");
		await q("UPDATE tracker_phases SET position = 500 WHERE id = $1", [first]);
		for (const { id } of [late, early, none]) await set(id, "epic_id", epic.id);
		await set(late.id, "phase_id", later);
		await set(early.id, "phase_id", first);
		await set(none.id, "plan_position", 1);
		expect((await move(epic)).status).toBe(200);
		const positions = await Promise.all(
			[early, late, none].map(
				async ({ id }) => (await stored(id)).plan_position,
			),
		);
		expect(positions).toEqual([1024, 2048, 3072]);
	});

	it("moves an Epic without Tasks, after the same question", async () => {
		const epic = await h.epic();
		await asks(() => patch(epic), { tasks: [], dependencies: [] });
		expect((await move(epic)).body).toMatchObject({ projectId: other });
	});

	it("is no move to the project it is in", async () => {
		const epic = await h.epic();
		const res = await patch(epic, { projectId: h.project, title: "Renamed" });
		expect(res.body).toMatchObject({ title: "Renamed", projectId: h.project });
		expect(res.status).toBe(200);
	});

	it.each(["done", "canceled"])("keeps a %s Epic closed", async (state) => {
		const epic = await h.epic();
		const task = await h.task("Shipped");
		await set(task.id, "epic_id", epic.id);
		await h.setSlot(task.id, state === "done" ? "done" : "canceled");
		await h.setSlot(epic.id, state);
		expect((await move(epic)).body).toMatchObject({ state, projectId: other });
		expect(await stored(task.id)).toMatchObject({
			project_id: other,
			epic_id: epic.id,
		});
	});

	it("applies the other changes of the request with it", async () => {
		const epic = await h.epic();
		const task = await h.task("Shipped");
		await set(task.id, "epic_id", epic.id);
		await h.setSlot(task.id, "done");
		const res = await move(epic, {
			title: "Pay",
			description: "Now",
			state: "done",
		});
		expect(res.body).toMatchObject({
			title: "Pay",
			description: "Now",
			state: "done",
			projectId: other,
		});
		expect(await stored(task.id)).toMatchObject({ project_id: other });
	});

	it("changes nothing when the state may not change", async () => {
		const g = await group();
		const preview = await patch(g.epic);
		for (const body of [{}, { confirmMove: preview.body.move.token }])
			await keeps(() => patch(g.epic, { ...body, state: "done" }), 409, {
				code: "epic_has_open_tasks",
			});
	});

	it("does not change the history of an ended sprint", async () => {
		const epic = await h.epic();
		const task = await h.task("Shipped");
		await set(task.id, "epic_id", epic.id);
		await q(
			"UPDATE tracker_projects SET sprints_enabled = true WHERE id = $1",
			[h.project],
		);
		const running = await sprint("Sprint 1", "running");
		await putInSprint(task, running);
		await h.setSlot(task.id, "done");
		const [{ version }] = await q(
			"SELECT version FROM tracker_sprints WHERE id = $1",
			[running],
		);
		const ended = await h.post(`/tracker/sprints/${running}/end`, {
			version,
			moveTo: null,
		});
		expect(ended.status).toBe(200);
		const history = async () =>
			(await h.get(`/tracker/sprints/${running}/history`)).body;
		const before = await history();
		expect((await move(epic)).status).toBe(200);
		expect(await history()).toEqual(before);
		expect(await links()).toEqual([]);
	});
});

describe.skipIf(!process.env.RUN_INTEGRATION)("the database", () => {
	it("refuses an Epic that leaves its Tasks or its workspace", async () => {
		const epic = await h.epic();
		const task = await h.task("Dark mode");
		await set(task.id, "epic_id", epic.id);
		const refusal = { constraint: "cards_epic_project_fixed" };
		await expect(set(epic.id, "project_id", other)).rejects.toMatchObject(
			refusal,
		);
		await set(task.id, "deleted_at", new Date());
		await expect(set(epic.id, "project_id", other)).rejects.toMatchObject(
			refusal,
		);
		await expect(
			set(epic.id, "workspace_id", h.fx.foreignWorkspaceId),
		).rejects.toMatchObject(refusal);
	});
});
