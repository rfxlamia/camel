// #413: the burndown of a sprint, and that nothing later changes an ended one.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-sprint-burndown.integration.test.ts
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
import { q } from "./subtask-harness.test-support.js";

const BASE = 3010;
const h = createEstimateHarness(BASE, currentUser);

let sprint: number;

const ok = async (sending: Promise<request.Response>) => {
	const res = await sending;
	expect(res.body.error).toBeUndefined();
	expect(res.status).toBeLessThan(300);
	return res.body;
};
const act = (id: number, action: string, body: object) =>
	ok(h.post(`/tracker/sprints/${id}/${action}`, body));
const burndown = (id = sprint) => h.get(`/tracker/sprints/${id}/burndown`);
const setZone = (zone: string) =>
	q(
		`INSERT INTO workspace_settings (workspace_id, timezone) VALUES ($1, $2)
		 ON CONFLICT (workspace_id) DO UPDATE SET timezone = EXCLUDED.timezone`,
		[BASE, zone],
	);
const storedZone = async () =>
	(await q("SELECT time_zone FROM tracker_sprints WHERE id = $1", [sprint]))[0]
		.time_zone as string | null;
/** The zone the list of sprints says its days are in (#576). */
const listedZone = async () =>
	(await ok(h.get(`/tracker/projects/${h.project}/sprints`))).sprints[0]
		.timeZone as string | null;
const taskIn = (title: string) =>
	h.task(title, { projectId: h.project, sprintId: sprint });

beforeEach(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await h.reset();
	await q("DELETE FROM workspace_settings WHERE workspace_id = $1", [BASE]);
	await q("UPDATE tracker_projects SET sprints_enabled = true WHERE id = $1", [
		h.project,
	]);
	// A sprint is a manager's to start and end.
	h.as(h.maya);
	const created = await ok(
		h.post(`/tracker/projects/${h.project}/sprints`, {
			startDate: "2026-01-01",
			endDate: "2099-01-01",
		}),
	);
	sprint = created.id;
	mockPublishEvent.mockReset().mockResolvedValue(undefined);
});

afterAll(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await dropCollabWorkspaces(BASE);
	await q("DELETE FROM users WHERE id = ANY($1)", [
		[h.budi, h.citra, h.maya, h.adi].map(({ id }) => id),
	]);
	await pool.end();
});

describe.skipIf(!process.env.RUN_INTEGRATION)(
	"the burndown of a sprint",
	() => {
		it("records the zone at the end and reads an ended sprint in it", async () => {
			await setZone("Asia/Jakarta");
			await taskIn("Task");
			await act(sprint, "start", { version: 1 });
			expect(await storedZone()).toBeNull();
			expect(await listedZone()).toBeNull();
			await act(sprint, "end", { version: 2, moveTo: null });
			expect(await storedZone()).toBe("Asia/Jakarta");

			// 20:00 UTC on the 2nd is already the 3rd in Jakarta.
			await q(
				`UPDATE tracker_sprints SET started_at = '2026-01-02 20:00Z',
			 ended_at = '2026-01-04 20:00Z' WHERE id = $1`,
				[sprint],
			);
			const before = (await burndown()).body;
			expect(before.days.map((day: { date: string }) => day.date)).toEqual([
				"2026-01-03",
				"2026-01-04",
				"2026-01-05",
			]);
			expect(before).toMatchObject({ endedEarly: true, zoneRecorded: true });
			await setZone("America/New_York");
			expect((await burndown()).body).toEqual(before);
			expect(await listedZone()).toBe("Asia/Jakarta");

			// A sprint from before the zone was recorded is read in UTC.
			await q("UPDATE tracker_sprints SET time_zone = NULL WHERE id = $1", [
				sprint,
			]);
			const old = (await burndown()).body;
			expect(old.zoneRecorded).toBe(false);
			expect(old.days[0].date).toBe("2026-01-02");
			await setZone("Asia/Tokyo");
			expect((await burndown()).body).toEqual(old);
			expect(await listedZone()).toBe("UTC");
		});

		it("is not ended early on its planned end date", async () => {
			await act(sprint, "start", { version: 1 });
			await act(sprint, "end", { version: 2, moveTo: null });
			await q(
				"UPDATE tracker_sprints SET end_date = (ended_at AT TIME ZONE 'UTC')::date WHERE id = $1",
				[sprint],
			);
			expect((await burndown()).body).toMatchObject({
				endedEarly: false,
				unit: "tasks",
			});
		});

		it("never changes after the sprint ended", async () => {
			const done = await h.insertColumn("Done", {
				role: "todo",
				isDone: true,
				position: 3000,
			});
			const tasks = [];
			for (const title of ["Done", "Open", "Gone", "Away"]) {
				const task = await taskIn(title);
				await h.assign(task, h.budi);
				await h.part(task, h.budi, 60);
				tasks.push(task);
			}
			const [finished, open, gone, away] = tasks;
			await act(sprint, "start", { version: 1 });
			h.as(h.budi);
			await h.part(open, h.budi, 90, 60);
			await ok(
				h.post(`/cards/${finished.id}/move`, { toColumnId: done, index: 0 }),
			);
			h.as(h.maya);
			await act(sprint, "end", { version: 2, moveTo: null });

			const before = (await burndown()).body;
			expect(before.unit).toBe("time");
			expect(before.start).toMatchObject({ remaining: 4, minutes: 240 });
			expect(before.days).toHaveLength(1);
			expect(before.days[0].tasks).toMatchObject({
				completed: 1,
				remaining: 3,
			});
			expect(before.days[0].minutes).toMatchObject({
				reestimated: 30,
				completed: 60,
				remaining: 210,
			});

			await ok(h.patch(`/cards/${finished.id}`, { title: "Changed" }));
			await h.setSlot(finished.id, "todo");
			await h.part(open, h.budi, 500, 90);
			await q("UPDATE cards SET project_id = $2 WHERE id = $1", [
				away.id,
				await h.insertProject("Other"),
			]);
			await q("DELETE FROM cards WHERE id = $1", [gone.id]);
			await h.setEnabled(false);
			await setZone("Asia/Tokyo");
			expect((await burndown()).body).toEqual(before);
		});

		it("shows a running sprint in the current unit, to any member", async () => {
			const task = await taskIn("Task");
			await h.assign(task, h.budi);
			await h.part(task, h.budi, 45);
			await act(sprint, "start", { version: 1 });
			h.as(h.citra);
			expect((await burndown()).body).toMatchObject({
				unit: "time",
				zoneRecorded: true,
				endedEarly: false,
				start: { remaining: 1, minutes: 45, unestimated: 0 },
			});
			await h.setEnabled(false);
			expect((await burndown()).body).toMatchObject({
				unit: "tasks",
				start: { remaining: 1, minutes: null, unestimated: null },
			});
		});

		it("exists only for a started sprint of a live project here", async () => {
			const status = async (id?: number) => (await burndown(id)).status;
			expect(await status()).toBe(404);
			await act(sprint, "start", { version: 1 });
			await act(sprint, "end", { version: 2, moveTo: null });
			await q(
				"UPDATE tracker_projects SET sprints_enabled = false WHERE id = $1",
				[h.project],
			);
			h.as(h.citra);
			expect(await status()).toBe(200);
			expect(await status(2_000_000_000)).toBe(404);
			expect((await h.get("/tracker/sprints/x/burndown")).status).toBe(400);

			const foreign = await h.insertProject("Theirs", h.fx.foreignWorkspaceId);
			const [other] = await q(
				`INSERT INTO tracker_sprints
				(project_id, number, name, start_date, end_date, started_at, ended_at)
			 VALUES ($1, 1, 'Theirs', '2026-01-01', '2026-01-02', now(), now())
			 RETURNING id`,
				[foreign],
			);
			expect(await status(other.id)).toBe(404);
			await q("UPDATE tracker_projects SET deleted_at = now() WHERE id = $1", [
				h.project,
			]);
			expect(await status()).toBe(404);
		});
	},
);
