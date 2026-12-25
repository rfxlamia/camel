// #478: what a confirmed Epic move keeps, who may make one, what is refused,
// that a failure or refusal changes nothing, and what runs beside it.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-epic-move-safety.integration.test.ts
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const { currentUser, mockPublishEvent, retryDelay } = vi.hoisted(() => ({
	currentUser: { id: 0, username: "", displayName: "" },
	mockPublishEvent: vi.fn(),
	retryDelay: vi.fn(),
}));

vi.mock("../../lib/busy-retry-delay.js", () => ({
	busyRetryDelay: retryDelay,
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
	during,
	q,
} from "./subtask-harness.test-support.js";

const BASE = 2810; // Unused by the other collab-fixture suites.
const h = createSubtaskHarness(BASE, currentUser);
const m = createProjectMoveHarness(h, mockPublishEvent);
const { asks, details, fill, keeps, link, phase, set, sprint, stored } = m;
/** Neither Owner, Admin nor a manager of a project. */
const PLAIN = { id: BASE * 10 + 5, username: "epicmover", displayName: "Eli" };

type Epic = { id: number; key: string; version: number };
let other: number;

beforeEach(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await h.reset();
	other = await h.insertProject("Release");
	await m.addMember(PLAIN);
	mockPublishEvent.mockReset().mockResolvedValue(undefined);
	retryDelay
		.mockReset()
		.mockImplementation(
			() => new Promise((resolve) => setTimeout(resolve, 50)),
		);
});

afterAll(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await dropCollabWorkspaces(BASE);
	await pool.end();
});

const patch = (epic: { id: number; version: number }, body: object = {}) =>
	h.patch(`/tracker/epics/${epic.id}`, {
		version: epic.version,
		projectId: other,
		...body,
	});
const tokenOf = async (epic: Epic, body: object = {}) =>
	(await patch(epic, body)).body.move.token as string;
const taskKeys = (res: { body: { move: { tasks: { key: string }[] } } }) =>
	res.body.move.tasks.map((task) => task.key);

describe.skipIf(!process.env.RUN_INTEGRATION)("a confirmed Epic move", () => {
	it("keeps every detail of its Tasks and Subtasks", async () => {
		const g = await m.epicGroup();
		const items = [g.board, g.loose, g.sub];
		for (const item of items) await fill(item);
		await h.patch(`/cards/${g.sub.id}`, { title: "Palette 2" });
		const before = await details();
		for (const { id } of items)
			for (const [table, rows] of Object.entries(before)) {
				if (table === "activity") continue;
				expect(rows.some((row) => row.card_id === id)).toBe(true);
			}
		const rows = await Promise.all(items.map(({ id }) => stored(id)));

		expect((await confirmMove((sent) => patch(g.epic, sent), {})).status).toBe(
			200,
		);
		const { activity, ...rest } = await details();
		const { activity: earlier, ...kept } = before;
		expect(rest).toEqual(kept);
		expect(activity.slice(0, earlier.length)).toEqual(earlier);
		const [board, loose, sub] = rows;
		const moved = {
			project_id: other,
			phase_id: null,
			sprint_id: null,
			sprint_position: null,
			updated_at: expect.anything(),
		};
		expect(await stored(g.board.id)).toEqual({
			...board,
			...moved,
			updated_at: board.updated_at,
			version: board.version + 1,
		});
		expect(await stored(g.loose.id)).toEqual({
			...loose,
			...moved,
			version: loose.version + 1,
			plan_position: 1024,
		});
		expect(await stored(g.sub.id)).toEqual(sub);
	});

	it("is open to a plain member, and to nobody outside the workspace", async () => {
		const { epic } = await m.epicGroup();
		const confirmed = { confirmMove: await tokenOf(epic) };
		Object.assign(currentUser, h.fx.outsider);
		for (const body of [{}, confirmed])
			await keeps(() => patch(epic, body), 404, {});
		Object.assign(currentUser, PLAIN);
		expect((await patch(epic, confirmed)).status).toBe(200);
	});

	it("never reaches an Epic that is deleted or of another workspace", async () => {
		const [theirs] = await q(
			`INSERT INTO cards (workspace_id, item_type, project_id, title, position, status_id)
			 VALUES ($1, 'epic', $2, 'Theirs', 0, (
				SELECT id FROM tracker_vocabularies
				WHERE workspace_id = $1 AND kind = 'status' AND slot = 'backlog'))
			 RETURNING id, version`,
			[
				h.fx.foreignWorkspaceId,
				await h.insertProject("Theirs", h.fx.foreignWorkspaceId),
			],
		);
		const before = await stored(theirs.id);
		await keeps(() => patch(theirs as Epic), 404, {});
		expect(await stored(theirs.id)).toEqual(before);
		const { epic } = await m.epicGroup();
		const confirmed = { confirmMove: await tokenOf(epic) };
		await set(epic.id, "deleted_at", new Date());
		for (const body of [{}, confirmed])
			await keeps(() => patch(epic, body), 404, {});
	});

	it("needs a live project of the workspace", async () => {
		const { epic } = await m.epicGroup();
		const confirmed = { confirmMove: await tokenOf(epic) };
		const foreign = await h.insertProject("Theirs", h.fx.foreignWorkspaceId);
		await q("UPDATE tracker_projects SET deleted_at = now() WHERE id = $1", [
			other,
		]);
		for (const projectId of [null, foreign, other, 2_147_483_647])
			for (const body of [{}, confirmed])
				await keeps(() => patch(epic, { projectId, ...body }), 400, {
					error: expect.any(String),
				});
	});

	it("refuses a stale version, confirmed or not", async () => {
		const { epic } = await m.epicGroup();
		const confirmed = { confirmMove: await tokenOf(epic) };
		await h.patch(`/tracker/epics/${epic.id}`, {
			version: epic.version,
			title: "Renamed",
		});
		for (const body of [{}, confirmed])
			await keeps(() => patch(epic, body), 409, { code: "version_conflict" });
	});

	type Group = Awaited<ReturnType<typeof m.epicGroup>>;
	it.each<[string, (g: Group) => Promise<unknown>]>([
		["a Task joins", (g) => set(g.stays.id, "epic_id", g.epic.id)],
		["a Task leaves", (g) => set(g.finished.id, "epic_id", null)],
		["a Subtask is added", (g) => h.subtask(g.loose.key, "Late")],
		["a Subtask is removed", (g) => set(g.sub.id, "deleted_at", new Date())],
		[
			"a phase changes",
			async (g) => set(g.board.id, "phase_id", await phase("Build")),
		],
		[
			"a sprint changes",
			async (g) => m.putInSprint(g.board.id, await sprint("Sprint 3")),
		],
		["a dependency changes", (g) => link(g.finished, g.stays)],
		[
			"a column changes",
			async (g) => set(g.board.id, "column_id", await h.insertColumn("Doing")),
		],
	])("asks again when %s after the preview", async (_name, change) => {
		const g = await m.epicGroup();
		const confirmed = { confirmMove: await tokenOf(g.epic) };
		await change(g);
		const res = await asks(() => patch(g.epic, confirmed));
		expect(res.body.move.token).not.toBe(confirmed.confirmMove);
	});

	it("asks again for another target", async () => {
		const { epic } = await m.epicGroup();
		const confirmed = { confirmMove: await tokenOf(epic) };
		const third = await h.insertProject("Later");
		await asks(() => patch(epic, { ...confirmed, projectId: third }), {
			to: { id: third },
		});
	});

	it.each([
		"tracker_dependency_removed",
		"update",
		"tracker_epic_updated",
	])("changes nothing when recording %s fails", async (eventType) => {
		const { epic } = await m.epicGroup();
		const body = { confirmMove: await tokenOf(epic) };
		await m.failingEvent(eventType, () =>
			keeps(() => patch(epic, body), 500, {}),
		);
		expect((await patch(epic, body)).status).toBe(200);
	});
});

describe.skipIf(!process.env.RUN_INTEGRATION)("beside an Epic move", () => {
	/** Holds `sql` uncommitted until the move gives up its first attempt. */
	async function whileHeld(sql: string, params: unknown[], epic: Epic) {
		const confirmed = { confirmMove: await tokenOf(epic) };
		const client = await pool.connect();
		try {
			await client.query("BEGIN");
			await client.query(sql, params);
			retryDelay.mockImplementationOnce(async () => {
				await client.query("COMMIT");
			});
			const res = await patch(epic, confirmed);
			expect(retryDelay).toHaveBeenCalled();
			expect(res.body).toMatchObject({ code: "project_move" });
			expect(res.status).toBe(409);
			return res;
		} finally {
			await client.query("ROLLBACK").catch(() => undefined);
			client.release();
		}
	}
	const epicsFit = () =>
		q(
			`SELECT c.id FROM cards AS c JOIN cards AS e ON e.id = c.epic_id
			 WHERE c.workspace_id = $1 AND c.project_id IS DISTINCT FROM e.project_id`,
			[h.fx.workspaceId],
		);

	it("a Task that joins is waited for and shown", async () => {
		const g = await m.epicGroup();
		const res = await whileHeld(
			"UPDATE cards SET epic_id = $2 WHERE id = $1",
			[g.stays.id, g.epic.id],
			g.epic,
		);
		expect(taskKeys(res)).toContain(g.stays.key);
	});

	it("a Task that leaves is waited for and left out", async () => {
		const g = await m.epicGroup();
		const res = await whileHeld(
			"UPDATE cards SET epic_id = NULL WHERE id = $1",
			[g.finished.id],
			g.epic,
		);
		expect(taskKeys(res)).not.toContain(g.finished.key);
	});

	it("a new Subtask is waited for and shown", async () => {
		const g = await m.epicGroup();
		const confirmed = { confirmMove: await tokenOf(g.epic) };
		const res = await during(
			[
				[
					`INSERT INTO cards (workspace_id, item_type, parent_id, title, position, status_id)
					 SELECT workspace_id, 'subtask', id, 'Late', 1, status_id
					 FROM cards WHERE id = $1`,
					[g.loose.id],
				],
			],
			() => patch(g.epic, confirmed),
		);
		expect(res.status).toBe(409);
		expect(res.body.move.tasks[1].subtasks).toEqual([
			expect.objectContaining({ title: "Late" }),
		]);
	});

	it("a link that waits for the moving Epic is refused", async () => {
		const epic = await h.epic();
		const task = await h.task("Late");
		const res = await during(
			[["UPDATE cards SET project_id = $2 WHERE id = $1", [epic.id, other]]],
			() => h.patch(`/cards/${task.id}`, { epicId: epic.id }),
		);
		expect(res.body.error).toBe("Choose an Epic from this task's project.");
		expect(res.status).toBe(400);
		expect(await epicsFit()).toEqual([]);
	});

	it("the database sees a link that was open when the Epic moved", async () => {
		const epic = await h.epic();
		const task = await h.task("Late");
		let refusal: unknown;
		await during(
			[["UPDATE cards SET epic_id = $2 WHERE id = $1", [task.id, epic.id]]],
			async () => {
				// Settled at once: it can fail before `during` looks at it.
				refusal = await set(epic.id, "project_id", other).then(
					() => null,
					(error: unknown) => error,
				);
				return undefined as never;
			},
		);
		expect(refusal).toMatchObject({ constraint: "cards_epic_project_fixed" });
		expect(await epicsFit()).toEqual([]);
	});
});
