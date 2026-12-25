// #411: the report of a running sprint.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-sprint-progress.integration.test.ts
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const { currentUser } = vi.hoisted(() => ({
	currentUser: { id: 0, username: "", displayName: "" },
}));

vi.mock("../../db/redis.js", () => ({
	getRedisClient: vi.fn(),
	connectRedis: vi.fn(),
}));

vi.mock("../../realtime.js", () => ({
	publishEvent: vi.fn().mockResolvedValue(undefined),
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
import { sprintReport } from "./tracker-sprint-report.js";

const BASE = 4110;
const h = createSubtaskHarness(BASE, currentUser);
const PLAIN = { id: BASE * 10 + 5, username: "reader411", displayName: "Rani" };

let sprint: number;
let done: number;

const ok = async (sending: Promise<request.Response>) => {
	const res = await sending;
	expect(res.body.error).toBeUndefined();
	expect(res.status).toBeLessThan(300);
	return res.body;
};
/** A date this many days from today (UTC, as the workspace has no zone). */
const day = (offset: number) =>
	new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const plan = async (startDate = day(-2), endDate = day(7)) =>
	(
		await ok(
			h.post(`/tracker/projects/${h.project}/sprints`, { startDate, endDate }),
		)
	).id as number;
const start = () =>
	ok(h.post(`/tracker/sprints/${sprint}/start`, { version: 1 }));
const taskIn = (title: string): Promise<Item> =>
	h.task(title, { projectId: h.project, sprintId: sprint });
const move = (item: Item, toColumnId: number) =>
	ok(h.post(`/cards/${item.id}/move`, { toColumnId, index: 0 }));
const report = (id = sprint) => h.get(`/tracker/sprints/${id}/progress`);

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
	done = await h.insertColumn("Done", {
		role: "todo",
		isDone: true,
		position: 3000,
	});
	sprint = await plan();
});

afterAll(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await dropCollabWorkspaces(BASE);
	await q("DELETE FROM users WHERE id = $1", [PLAIN.id]);
	await pool.end();
});

describe.skipIf(!process.env.RUN_INTEGRATION)(
	"a running sprint's report",
	() => {
		it("counts completed over eligible Tasks and the days", async () => {
			const [a, b] = [await taskIn("Done"), await taskIn("Canceled")];
			const c = await taskIn("Open");
			await ok(h.createSubtask(c.key, { title: "Sub" }));
			await start();
			await move(a, done);
			await move(b, done);
			await h.setSlot(b.id, "canceled");

			Object.assign(currentUser, PLAIN);
			const res = await report();
			expect(res.status).toBe(200);
			expect(res.body).toEqual({
				days: { total: 10, elapsed: 2, remaining: 8, overdueBy: 0 },
				progress: { eligible: 2, completed: 1, percent: 50 },
				commitment: {
					committed: 3,
					completed: 1,
					canceled: 1,
					removed: 0,
					added: 0,
				},
				effort: null,
				capacity: {
					from: day(0),
					to: day(7),
					workingDays: expect.any(Number),
					members: [],
				},
				health: {
					state: "on_track",
					timePercent: 20,
					gap: -30,
					openTasks: 1,
					overloaded: [],
				},
			});
		});

		it("compares the scope with what was committed at start", async () => {
			const early = await taskIn("Done before start");
			await move(early, done);
			const [out, back, gone, stays] = [
				await taskIn("Taken out"),
				await taskIn("Put back"),
				await taskIn("Deleted"),
				await taskIn("Canceled"),
			];
			await start();
			const place = async (item: Item, sprintId: number | null) =>
				ok(
					h.patch(`/work-items/${item.key}/sprint`, {
						version: (await h.stored(item.id)).version,
						sprintId,
					}),
				);
			await place(out, null);
			await place(back, null);
			await place(back, sprint);
			expect(
				(await request(h.app).delete(h.at(`/cards/${gone.id}`))).status,
			).toBe(204);
			await move(stays, done);
			await h.setSlot(stays.id, "canceled");
			await taskIn("Added later");

			const res = await report();
			expect(res.body.commitment).toEqual({
				committed: 4,
				completed: 0,
				canceled: 1,
				removed: 2,
				added: 1,
			});
			expect(res.body.progress).toEqual({
				eligible: 2,
				completed: 0,
				percent: 0,
			});
		});

		it("shows estimated effort only with time estimates on", async () => {
			const [a, b] = [await taskIn("Done"), await taskIn("Open")];
			const c = await taskIn("Canceled");
			await taskIn("Unestimated");
			for (const task of [a, b, c]) {
				await q(
					"INSERT INTO card_assignees (card_id, user_id) VALUES ($1, $2)",
					[task.id, PLAIN.id],
				);
			}
			const estimate = (item: Item, minutes: number) =>
				q(
					`INSERT INTO card_time_estimates (card_id, user_id, minutes)
				 VALUES ($1, $2, $3)
				 ON CONFLICT (card_id, user_id) DO UPDATE SET minutes = $3`,
					[item.id, PLAIN.id, minutes],
				);
			await estimate(a, 60);
			await estimate(b, 120);
			await estimate(c, 600);
			await start();
			await move(a, done);
			await move(c, done);
			await h.setSlot(c.id, "canceled");
			expect((await report()).body.effort).toBeNull();

			await q(
				"UPDATE tracker_projects SET time_estimates_enabled = true WHERE id = $1",
				[h.project],
			);
			expect((await report()).body.effort).toEqual({
				doneMinutes: 60,
				totalMinutes: 180,
				missing: 1,
				percent: 33,
			});

			await estimate(a, 0);
			await estimate(b, 0);
			expect((await report()).body.effort).toEqual({
				doneMinutes: 0,
				totalMinutes: 0,
				missing: 1,
				percent: null,
			});
		});

		it("says how long it is overdue", async () => {
			await start();
			await q(
				"UPDATE tracker_sprints SET start_date = $2, end_date = $3 WHERE id = $1",
				[sprint, day(-10), day(-3)],
			);
			const res = await report();
			expect(res.body.days).toEqual({
				total: 8,
				elapsed: 8,
				remaining: 0,
				overdueBy: 3,
			});
			expect(res.body.progress).toEqual({
				eligible: 0,
				completed: 0,
				percent: null,
			});
			expect(res.body.health.state).toBe("insufficient_data");

			await q(
				"UPDATE cards SET sprint_id = $2, sprint_position = 1 WHERE id = $1",
				[(await h.task("Late")).id, sprint],
			);
			expect((await report()).body.health).toMatchObject({
				state: "off_track",
				gap: 100,
				openTasks: 1,
			});
		});

		it("exists only while the sprint runs and planning is on", async () => {
			expect((await report()).status).toBe(404);
			await start();
			expect((await report()).status).toBe(200);
			// The sprint query itself is scoped, not only the membership check.
			expect(await sprintReport(h.fx.foreignWorkspaceId, sprint)).toBeNull();
			expect((await report(999_999_999)).status).toBe(404);
			expect(
				(
					await request(h.app).get(
						h.at(
							`/tracker/sprints/${sprint}/progress`,
							h.fx.foreignWorkspaceId,
						),
					)
				).status,
			).toBeGreaterThanOrEqual(403);
			await q(
				"UPDATE tracker_projects SET sprints_enabled = false WHERE id = $1",
				[h.project],
			);
			expect((await report()).status).toBe(404);
			await q(
				"UPDATE tracker_projects SET sprints_enabled = true WHERE id = $1",
				[h.project],
			);
			await ok(
				h.post(`/tracker/sprints/${sprint}/end`, {
					version: 2,
					moveTo: null,
					tasks: [],
				}),
			);
			expect((await report()).status).toBe(404);
		});
	},
);
