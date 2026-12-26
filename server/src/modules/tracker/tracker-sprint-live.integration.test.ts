// #409, S10.1: every change to a sprint, or to a Task that Planning shows, is
// announced after its commit, with an event that Planning acts on.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-sprint-live.integration.test.ts

import request, { type Response } from "supertest";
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
import { insertSpareColumns } from "../../lib/spare-columns.test-support.js";
import {
	createSubtaskHarness,
	type Item,
	q,
} from "./subtask-harness.test-support.js";

const BASE = 2700;
const h = createSubtaskHarness(BASE, currentUser);
const DATES = { startDate: "2026-01-01", endDate: "2099-01-01" };
type Event = {
	type: string | string[];
	cardId?: number;
	trackerItemId?: number;
	payload?: { key?: string };
};

let sprint: number;
let other: number;

/** What Planning shows, as any other connection reads it. */
const planning = async () => ({
	sprints: await q(
		`SELECT id, name, goal, started_at, ended_at, deleted_at, version
		 FROM tracker_sprints WHERE project_id = $1 ORDER BY id`,
		[h.project],
	),
	tasks: await q(
		`SELECT id, title, project_id, sprint_id, sprint_position, status_id, version
		 FROM cards WHERE workspace_id = $1 AND deleted_at IS NULL ORDER BY id`,
		[h.fx.workspaceId],
	),
});

/**
 * Runs a write and checks that it changed something and sent the event after
 * its commit: what others could read then is what they read in the end.
 */
async function announces(
	send: () => Promise<Response>,
	expected: Partial<Event>,
) {
	const sent: { event: Event; seen: unknown }[] = [];
	mockPublishEvent.mockImplementation(async (_workspaceId, event: Event) => {
		sent.push({ event, seen: await planning() });
	});
	const before = await planning();
	const res = await send();
	mockPublishEvent.mockReset();
	expect(res.status, JSON.stringify(res.body)).toBeLessThan(300);
	const after = await planning();
	expect(after).not.toEqual(before);
	const match = sent.find(
		({ event }) =>
			[expected.type].flat().includes(event.type as string) &&
			(expected.cardId === undefined || event.cardId === expected.cardId) &&
			(expected.trackerItemId === undefined ||
				event.trackerItemId === expected.trackerItemId) &&
			(expected.payload === undefined ||
				event.payload?.key === expected.payload.key),
	);
	expect(
		match,
		`${expected.type} among ${sent.map(({ event }) => event.type)}`,
	).toBeDefined();
	expect(match?.seen).toEqual(after);
	return res;
}

const PROJECT = { type: "tracker.project.updated" };
const sprintsPath = () => `/tracker/projects/${h.project}/sprints`;
const remove = async (path: string, body: object = {}) =>
	request(h.app).delete(h.at(path)).send(body);
const version = async ({ id }: { id: number }) => (await h.stored(id)).version;
const plan = async () => (await h.post(sprintsPath(), DATES)).body.id as number;
const boardTask = (title: string, sprintId: number | null = sprint) =>
	h.task(title, { projectId: h.project, ...(sprintId && { sprintId }) });
const place = async (task: Item, sprintId: number | null, near: object = {}) =>
	h.patch(`/work-items/${task.key}/sprint`, {
		version: await version(task),
		sprintId,
		...near,
	});
const setStatus = async (task: Item, slot: string) =>
	h.patch(`/work-items/${task.key}`, {
		version: await version(task),
		statusId: await h.statusId(slot),
	});
/** The done column of the workspace; the fixture has none. */
const doneColumn = () =>
	h.insertColumn("Done", { role: "in_progress", isDone: true, position: 9000 });

beforeEach(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	mockPublishEvent.mockReset();
	await h.reset();
	await q("UPDATE tracker_projects SET sprints_enabled = true WHERE id = $1", [
		h.project,
	]);
	await insertSpareColumns(h.fx.workspaceId);
	sprint = await plan();
	other = await plan();
});

afterAll(async () => {
	if (process.env.RUN_INTEGRATION) {
		await dropCollabWorkspaces(BASE);
	}
	await pool.end();
});

describe.skipIf(!process.env.RUN_INTEGRATION)("live sprint changes", () => {
	it("announces creating, editing and deleting a sprint", async () => {
		await announces(() => h.post(sprintsPath(), DATES), PROJECT);
		await announces(
			() => h.patch(`/tracker/sprints/${sprint}`, { version: 1, goal: "Pay" }),
			PROJECT,
		);
		await boardTask("Task", other);
		await announces(
			() => remove(`/tracker/sprints/${other}`, { version: 1 }),
			PROJECT,
		);
	});

	it("announces starting a sprint, and ending it with its Tasks", async () => {
		await boardTask("Open");
		await announces(
			() => h.post(`/tracker/sprints/${sprint}/start`, { version: 1 }),
			PROJECT,
		);
		await announces(
			() =>
				h.post(`/tracker/sprints/${sprint}/end`, { version: 2, moveTo: other }),
			PROJECT,
		);
	});
});

describe.skipIf(!process.env.RUN_INTEGRATION)("live Task changes", () => {
	it("announces a Task made in a sprint", async () => {
		await announces(
			() =>
				h.post("/work-items", {
					title: "New",
					projectId: h.project,
					sprintId: sprint,
				}),
			{ type: "card.created" },
		);
	});

	/** Each kind of Task: how it is made, and how its events name it. */
	const kinds = [
		{
			kind: "a Board card",
			make: (title: string, _n: number) => boardTask(title, null),
			named: (type: string, { id }: Item) => ({
				type: `card.${type}`,
				cardId: id,
			}),
			path: ({ id }: Item) => `/cards/${id}`,
		},
		{
			kind: "an unplaced Task",
			make: (title: string, n: number) => h.unplacedTask(title, 9100 + n),
			named: (type: string, { id }: Item) => ({
				type: `tracker.${type}`,
				trackerItemId: id,
			}),
			path: ({ key }: Item) => `/work-items/${key}`,
		},
	];

	it.each(kinds)("announces planning $kind", async ({ make, named }) => {
		const [first, task] = [await make("First", 1), await make("Task", 2)];
		const event = { ...named("updated", task), payload: { key: task.key } };
		await place(first, sprint);
		await announces(() => place(task, sprint), event);
		await announces(() => place(task, sprint, { afterKey: first.key }), event);
		await announces(() => place(task, null), event);
	});

	it.each(
		kinds,
	)("announces the status, title, project and deletion of $kind", async ({
		kind,
		make,
		named,
		path,
	}) => {
		const task = await make("Task", 1);
		await doneColumn();
		// One column per status, so no change has to ask which one.
		await q("DELETE FROM columns WHERE workspace_id = $1 AND title LIKE $2", [
			h.fx.workspaceId,
			"Spare%",
		]);
		await place(task, sprint);
		await h.post(`/tracker/sprints/${sprint}/start`, { version: 1 });
		for (const slot of ["done", "backlog", "canceled", "backlog"])
			await announces(
				() => setStatus(task, slot),
				// A Board card may change its column with its status.
				kind === "a Board card"
					? { type: ["card.updated", "card.moved"], cardId: task.id }
					: named("updated", task),
			);
		await announces(
			async () =>
				h.patch(path(task), { version: await version(task), title: "Renamed" }),
			named("updated", task),
		);
		await announces(
			async () =>
				h.confirmedPatch(path(task), {
					version: await version(task),
					projectId: null,
				}),
			named("updated", task),
		);
		await announces(
			async () => remove(path(task), { version: await version(task) }),
			named("deleted", task),
		);
	});

	it("announces a Task finished on the Board, in My Work or by its column", async () => {
		const done = await doneColumn();
		const task = await boardTask("Task");
		await announces(
			async () =>
				h.post(`/cards/${task.id}/move`, {
					toColumnId: done,
					index: 0,
					version: await version(task),
				}),
			{ type: "card.moved", cardId: task.id },
		);
		const mine = await boardTask("Mine");
		await q("INSERT INTO card_assignees (card_id, user_id) VALUES ($1, $2)", [
			mine.id,
			currentUser.id,
		]);
		await announces(
			async () =>
				request(h.app)
					.post(`/api/my-work/${h.fx.workspaceId}/board/${mine.key}/done`)
					.send({ version: await version(mine) }),
			{ type: "card.moved", cardId: mine.id },
		);
		const last = await boardTask("Last");
		const { column_id } = await h.stored(last.id);
		await announces(() => h.patch(`/columns/${column_id}`, { isDone: true }), {
			type: "card.updated",
			cardId: last.id,
		});
	});

	it("announces a Task deleted with its column", async () => {
		const task = await boardTask("Task");
		const { column_id } = await h.stored(task.id);
		await announces(
			() => deleteColumnAndCards(h.app, h.at(`/columns/${column_id}`)),
			{
				type: "card.deleted",
				cardId: task.id,
				payload: { key: task.key },
			},
		);
	});
});
