// #413: the trends over a project's ended sprints.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-sprint-trends.integration.test.ts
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

const BASE = 3020;
const h = createEstimateHarness(BASE, currentUser);

const ok = async (sending: Promise<request.Response>) => {
	const res = await sending;
	expect(res.body.error).toBeUndefined();
	expect(res.status).toBeLessThan(300);
	return res.body;
};
const act = (id: number, action: string, body: object) =>
	ok(h.post(`/tracker/sprints/${id}/${action}`, body));
const trends = (project = h.project) =>
	h.get(`/tracker/projects/${project}/sprint-trends`);
const plan = async (endDate = "2099-01-01") =>
	(
		await ok(
			h.post(`/tracker/projects/${h.project}/sprints`, {
				startDate: "2026-01-01",
				endDate,
			}),
		)
	).id as number;
let done: number;
const finish = (item: { id: number }) =>
	ok(h.post(`/cards/${item.id}/move`, { toColumnId: done, index: 0 }));
/** A started sprint with these Tasks, each estimated when minutes are given. */
async function running(tasks: [string, number?][], endDate?: string) {
	const id = await plan(endDate);
	const items: Record<string, Awaited<ReturnType<typeof h.task>>> = {};
	for (const [title, minutes] of tasks) {
		const item = await h.task(title, { projectId: h.project, sprintId: id });
		items[title] = item;
		if (minutes === undefined) continue;
		await h.assign(item, h.budi);
		await h.part(item, h.budi, minutes);
	}
	await act(id, "start", { version: 1 });
	return { id, items };
}
async function end(id: number, moveTo: number | null = null) {
	await act(id, "end", { version: 2, moveTo });
}
const setDates = (id: number, endedAt: string, endDate: string) =>
	q(
		`UPDATE tracker_sprints SET started_at = '2026-01-01 01:00Z',
		 ended_at = $2, end_date = $3 WHERE id = $1`,
		[id, endedAt, endDate],
	);

beforeEach(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await h.reset();
	await q("DELETE FROM workspace_settings WHERE workspace_id = $1", [BASE]);
	await q("UPDATE tracker_projects SET sprints_enabled = true WHERE id = $1", [
		h.project,
	]);
	done = await h.insertColumn("Done", {
		role: "todo",
		isDone: true,
		position: 3000,
	});
	h.as(h.maya);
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

describe.skipIf(!process.env.RUN_INTEGRATION)("the trends of sprints", () => {
	it("is empty without an ended sprint, also with one running", async () => {
		await plan();
		await running([["Task"]]);
		expect((await trends()).body).toEqual({
			timeEstimatesOn: true,
			sprints: [],
			average: {
				sprints: 0,
				tasks: null,
				timeSprints: 0,
				minutes: null,
				missing: 0,
			},
		});
	});

	it("counts a carried Task where it finished and leaves early ones out", async () => {
		const first = await running([
			["Done", 60],
			["Carried", 30],
		]);
		await finish(first.items.Done);
		const next = await plan();
		await end(first.id, next);
		await act(next, "start", { version: 1 });
		await finish(first.items.Carried);
		await act(next, "end", { version: 2, moveTo: null });
		// The first ended on its planned end date, the second before it.
		await setDates(first.id, "2026-01-05 12:00Z", "2026-01-05");
		await setDates(next, "2026-01-08 12:00Z", "2026-01-20");

		const { body } = await trends();
		expect(body.sprints).toMatchObject([
			{
				id: first.id,
				completed: 1,
				endedDay: "2026-01-05",
				endedEarly: false,
				effort: { minutes: 60, missing: 0 },
			},
			{
				id: next,
				completed: 1,
				endedEarly: true,
				effort: { minutes: 30, missing: 0 },
			},
		]);
		expect(body.average).toEqual({
			sprints: 1,
			tasks: 1,
			timeSprints: 1,
			minutes: 60,
			missing: 0,
		});
	});

	it("never changes what ended sprints show", async () => {
		const sprint = await running([
			["Renamed", 60],
			["Reopened", 30],
			["Deleted", 15],
			["Moved", 5],
		]);
		for (const item of Object.values(sprint.items)) await finish(item);
		await end(sprint.id);
		const before = (await trends()).body;
		expect(before.sprints).toMatchObject([
			{ completed: 4, effort: { minutes: 110, missing: 0 } },
		]);

		const { Renamed, Reopened, Deleted, Moved } = sprint.items;
		await ok(h.patch(`/cards/${Renamed.id}`, { title: "Changed" }));
		await h.setSlot(Reopened.id, "todo");
		h.as(h.budi);
		await h.part(Renamed, h.budi, 500, 60);
		await q("DELETE FROM cards WHERE id = $1", [Deleted.id]);
		await q("UPDATE cards SET project_id = $2 WHERE id = $1", [
			Moved.id,
			await h.insertProject("Other"),
		]);
		await q(
			`INSERT INTO workspace_settings (workspace_id, timezone)
			 VALUES ($1, 'Asia/Tokyo')`,
			[BASE],
		);
		expect((await trends()).body).toEqual(before);

		await h.setEnabled(false);
		expect((await trends()).body).toMatchObject({
			timeEstimatesOn: false,
			sprints: [{ completed: 4, effort: null }],
			average: { tasks: before.average.tasks, minutes: null, timeSprints: 0 },
		});
		await h.setEnabled(true);
		expect((await trends()).body).toEqual(before);
	});

	it("shows Tasks alone for a sprint that recorded no estimates", async () => {
		await h.setEnabled(false);
		const sprint = await running([["Task"]]);
		await finish(sprint.items.Task);
		await end(sprint.id);
		await h.setEnabled(true);
		expect((await trends()).body.sprints).toMatchObject([
			{ completed: 1, effort: null },
		]);
	});

	it("is readable by any member, for a live project here", async () => {
		await q(
			"UPDATE tracker_projects SET sprints_enabled = false WHERE id = $1",
			[h.project],
		);
		h.as(h.citra);
		expect((await trends()).status).toBe(200);
		const foreign = await h.insertProject("Theirs", h.fx.foreignWorkspaceId);
		expect((await trends(foreign)).status).toBe(404);
		expect((await h.get("/tracker/projects/x/sprint-trends")).status).toBe(400);
		await q("UPDATE tracker_projects SET deleted_at = now() WHERE id = $1", [
			h.project,
		]);
		expect((await trends()).status).toBe(404);
	});
});
