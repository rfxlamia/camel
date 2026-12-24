// #410: what an ended sprint's history says about estimates.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-estimate-history.integration.test.ts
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
import { createEstimateHarness } from "./estimate-harness.test-support.js";
import { type Item, q } from "./subtask-harness.test-support.js";

const BASE = 2950; // Unused by the other collab-fixture suites.
const h = createEstimateHarness(BASE, currentUser);
const { budi, citra, maya, adi } = h;

let sprint: number;
let task: Item;

const makeSprint = async (number: number) =>
	(
		await q(
			`INSERT INTO tracker_sprints (project_id, number, name, start_date, end_date)
			 VALUES ($1, $2, 'S', '2026-01-01', '2099-01-01') RETURNING id`,
			[h.project, number],
		)
	)[0].id as number;
const ok = async (sent: Promise<request.Response>) => {
	const res = await sent;
	expect(res.body?.error).toBeUndefined();
	expect(res.status).toBeLessThan(300);
	return res;
};
const manage = (path: string, body: object) => {
	h.as(maya);
	return h.post(path, body);
};
const start = () =>
	ok(manage(`/tracker/sprints/${sprint}/start`, { version: 1 }));
const end = () =>
	manage(`/tracker/sprints/${sprint}/end`, {
		version: 2,
		moveTo: null,
		tasks: [],
	});
const patch = (path: string, body: object, as = maya) => {
	h.as(as);
	return ok(h.patch(path, body));
};
const remove = (path: string, as = maya) => {
	h.as(as);
	return ok(request(h.app).delete(h.at(path)));
};
const figures = (minutes: number | null, missing = 0) => ({ minutes, missing });
const history = async () => {
	const { body } = await ok(h.get(`/tracker/sprints/${sprint}/history`));
	return {
		...body,
		of: (item: Item) =>
			body.tasks.find(({ id }: { id: number }) => id === item.id)?.estimate,
	};
};
const place = async (item: Item, sprintId: number | null) =>
	patch(`/work-items/${item.key}/sprint`, {
		version: (await h.stored(item.id)).version,
		sprintId,
	});
const status = async (item: Item, slot: string) =>
	patch(`/work-items/${item.key}`, { statusId: await h.statusId(slot) });
const estimated = async (title: string, minutes: number | null) => {
	const item = await h.task(title, { projectId: h.project, sprintId: sprint });
	await h.assign(item, budi);
	if (minutes !== null) await h.part(item, budi, minutes);
	return item;
};

describe.runIf(process.env.RUN_INTEGRATION)(
	"estimates in a sprint's history",
	() => {
		beforeEach(async () => {
			await h.reset();
			await q(
				"UPDATE tracker_projects SET sprints_enabled = true WHERE id = $1",
				[h.project],
			);
			await h.insertColumn("Done", { role: "todo", isDone: true });
			sprint = await makeSprint(1);
			task = await estimated("Task", 90);
			mockPublishEvent.mockReset().mockResolvedValue(undefined);
		});
		afterAll(async () => {
			await dropCollabWorkspaces(BASE);
			await q("DELETE FROM users WHERE id = ANY($1)", [
				[budi, citra, maya, adi].map(({ id }) => id),
			]);
			await pool.end();
		});

		it("tells each Task's first and last one, and both totals (E6.3)", async () => {
			const zero = await estimated("Zero", 0);
			const unknown = await estimated("Unknown", null);
			const out = await estimated("Out", 1000);
			const back = await estimated("Back", 5);
			const canceled = await estimated("Canceled", 2000);
			const reopened = await estimated("Reopened", 7);
			await start();
			await h.part(task, budi, 120, 90);
			await h.assign(task, citra);
			await status(zero, "done");
			await place(out, null);
			await h.part(out, budi, 1, 1000);
			await place(back, null);
			await h.part(back, budi, 6, 5);
			await place(back, sprint);
			await status(canceled, "canceled");
			await status(reopened, "canceled");
			await status(reopened, "backlog");
			await status(reopened, "done");
			h.as(maya);
			const late = await estimated("Late", 30);
			await ok(end());

			const told = await history();
			const same = (minutes: number | null, missing = 0) => ({
				from: figures(minutes, missing),
				to: figures(minutes, missing),
			});
			expect(told.of(task)).toEqual({ from: figures(90), to: figures(120, 1) });
			expect(told.of(zero)).toEqual(same(0));
			expect(told.of(unknown)).toEqual(same(null, 1));
			expect(told.of(out)).toEqual(same(1000));
			expect(told.of(back)).toEqual({ from: figures(5), to: figures(6) });
			expect(told.of(canceled)).toEqual(same(2000));
			expect(told.of(reopened)).toEqual(same(7));
			expect(told.of(late)).toEqual({
				from: figures(null, 1),
				to: figures(30),
			});
			expect(told.estimate).toEqual({
				start: figures(90 + 0 + 1000 + 5 + 2000 + 7, 1),
				end: figures(120 + 0 + 6 + 7 + 30, 2),
			});
		});

		it("stays the same after everything that can follow (E6.3, E1.2)", async () => {
			const [closed, gone] = [
				await estimated("Closed", 10),
				await estimated("Gone", 20),
			];
			await start();
			await status(closed, "done");
			await ok(end());
			const before = (await history()).estimate;
			const { tasks } = await history();
			expect(before).toEqual({ start: figures(120), end: figures(120) });

			// Saved while the sprint ended, and logged behind the closing row.
			await q(
				`INSERT INTO tracker_sprint_events
			 (sprint_id, card_id, workspace_name, title, kind, estimate_minutes, estimate_missing)
			 VALUES ($1, $2, 'W', 'Late', 'estimated', 9999, 0)`,
				[sprint, task.id],
			);
			await h.part(task, budi, 1, 90);
			await status(closed, "backlog");
			await h.part(closed, budi, 2, 10);
			await remove(`/cards/${gone.id}`);
			await q("DELETE FROM cards WHERE id = $1", [gone.id]);
			await h.setEnabled(false);
			h.as(citra);
			const after = await history();
			expect(after.tasks).toEqual(tasks);
			expect(after.estimate).toEqual(before);
		});

		it("tells none when estimates were off all along (E6.3)", async () => {
			// The Task brought its part from a project that has them on.
			await h.setEnabled(false);
			await start();
			await ok(end());
			await h.setEnabled(true);
			const told = await history();
			expect(told.estimate).toBeNull();
			expect(told.of(task)).toBeNull();
		});

		it("tells them when they were turned on while it ran", async () => {
			await h.setEnabled(false);
			await start();
			const [{ version }] = await q(
				"SELECT version FROM tracker_projects WHERE id = $1",
				[h.project],
			);
			await patch(`/tracker/projects/${h.project}/settings`, {
				version,
				timeEstimatesEnabled: true,
			});
			await ok(end());
			expect((await history()).estimate).toEqual({
				start: figures(90),
				end: figures(90),
			});
		});

		it("tells none when no time was ever known, and reads rows without figures as unknown", async () => {
			await h.part(task, budi, null, 90);
			await start();
			await ok(end());
			// This one came too late to count.
			await q(
				`INSERT INTO tracker_sprint_events
			 (sprint_id, card_id, workspace_name, title, kind, estimate_minutes, estimate_missing)
			 VALUES ($1, $2, 'W', 'Late', 'estimated', 9999, 0)`,
				[sprint, task.id],
			);
			expect(await history()).toMatchObject({
				estimate: null,
				tasks: [{ title: "Task", outcome: "moved_on", estimate: null }],
			});
			await q(
				`INSERT INTO tracker_sprint_events
			 (sprint_id, card_id, workspace_name, title, kind, estimate_minutes, estimate_missing)
			 VALUES ($1, 1, 'W', 'A', 'added', 15, 0), ($1, 2, 'W', 'B', 'in_scope', 1, 0)`,
				[sprint],
			);
			await q(
				`UPDATE tracker_sprint_events
			 SET estimate_minutes = NULL, estimate_missing = NULL
			 WHERE sprint_id = $1 AND card_id = 2`,
				[sprint],
			);
			const told = await history();
			expect(told.tasks.at(-1).estimate).toEqual({
				from: figures(null, 1),
				to: figures(null, 1),
			});
		});

		it("tells none of a sprint of before estimates", async () => {
			await start();
			await ok(end());
			await q(
				`UPDATE tracker_sprint_events SET estimate_minutes = NULL, estimate_missing = 1
			 WHERE sprint_id = $1 AND kind = 'in_scope'`,
				[sprint],
			);
			await q(
				"UPDATE tracker_sprints SET estimates_used = false WHERE id = $1",
				[sprint],
			);
			expect((await history()).estimate).toBeNull();
		});
	},
);
