// #411: capacity in the report of a running sprint.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-sprint-capacity.integration.test.ts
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
import { createEstimateHarness } from "./estimate-harness.test-support.js";
import { type Item, q } from "./subtask-harness.test-support.js";
import { sprintCapacity } from "./tracker-sprint-capacity.js";

const BASE = 4111;
const h = createEstimateHarness(BASE, currentUser);

let sprint: number;

/** A date this many days from today (UTC, as the workspace has no zone). */
const day = (offset: number) =>
	new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const plan = async (startDate: string, endDate: string) => {
	h.as(h.maya);
	const res = await h.post(`/tracker/projects/${h.project}/sprints`, {
		startDate,
		endDate,
	});
	expect(res.status).toBe(201);
	return res.body.id as number;
};
const start = async () => {
	h.as(h.maya);
	const res = await h.post(`/tracker/sprints/${sprint}/start`, { version: 1 });
	expect(res.status).toBe(200);
	h.as(h.budi);
};
const assign = (item: { id: number }, user: { id: number }) =>
	q("INSERT INTO card_assignees (card_id, user_id) VALUES ($1, $2)", [
		item.id,
		user.id,
	]);
const give = async (
	item: { id: number },
	user: { id: number },
	minutes: number,
) => {
	await assign(item, user);
	await q(
		`INSERT INTO card_time_estimates (card_id, user_id, minutes)
		 VALUES ($1, $2, $3)`,
		[item.id, user.id, minutes],
	);
};
const hours = (user: { id: number }, weeklyMinutes: number) =>
	q(
		`INSERT INTO member_capacity (workspace_id, user_id, weekly_minutes)
		 VALUES ($1, $2, $3)`,
		[BASE, user.id, weeklyMinutes],
	);
const taskIn = (title: string): Promise<Item> =>
	h.task(title, { projectId: h.project, sprintId: sprint });
const report = async () => {
	const res = await h.get(`/tracker/sprints/${sprint}/progress`);
	expect(res.status).toBe(200);
	return res.body;
};
const memberOf = async (user: { id: number }) =>
	(await report()).capacity.members.find(
		(m: { userId: number }) => m.userId === user.id,
	);

beforeEach(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await h.reset();
	await q("UPDATE tracker_projects SET sprints_enabled = true WHERE id = $1", [
		h.project,
	]);
	await q("DELETE FROM member_capacity WHERE workspace_id = $1", [BASE]);
	sprint = await plan(day(-2), day(11));
	h.as(h.budi);
});

afterAll(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await dropCollabWorkspaces(BASE);
	await pool.end();
});

describe.skipIf(!process.env.RUN_INTEGRATION)("a sprint's capacity", () => {
	it("has nobody without assignees", async () => {
		await taskIn("Nobody's");
		await start();
		expect((await report()).capacity).toEqual({
			from: day(0),
			to: day(11),
			workingDays: expect.any(Number),
			members: [],
		});
	});

	it("tells configured, unconfigured and zero apart", async () => {
		const [a, b, c] = [await taskIn("A"), await taskIn("B"), await taskIn("C")];
		await give(a, h.budi, 500_000);
		await give(b, h.citra, 60);
		await give(c, h.adi, 60);
		await hours(h.budi, 600);
		await hours(h.adi, 0);
		await start();

		const { members } = (await report()).capacity;
		expect(members.map((m: { displayName: string }) => m.displayName)).toEqual([
			"Adi",
			"Budi",
			"Citra",
		]);
		const [adi, budi, citra] = members;
		expect(adi).toMatchObject({
			capacityMinutes: 0,
			unavailable: true,
			overloaded: true,
		});
		expect(budi.capacityMinutes).toBeGreaterThan(0);
		expect(budi.overloaded).toBe(true);
		expect(citra).toMatchObject({
			capacityMinutes: null,
			unavailable: false,
			overloaded: false,
			plannedMinutes: expect.any(Number),
		});
		expect(Object.keys(citra).sort()).toEqual(
			[
				"userId",
				"displayName",
				"capacityMinutes",
				"unavailable",
				"plannedMinutes",
				"unscheduledMinutes",
				"overdueMinutes",
				"unestimated",
				"overloaded",
			].sort(),
		);

		const { health } = await report();
		expect(health.gap).toBeLessThanOrEqual(25);
		expect(health.overloaded).toEqual(["Adi", "Budi"]);
		expect(health.state).not.toBe("on_track");

		// Overload warns: assigning more work still succeeds.
		const more = await taskIn("More");
		const res = await h.patch(`/cards/${more.id}`, {
			version: (await h.stored(more.id)).version,
			assigneeIds: [h.budi.id],
		});
		expect(res.status).toBe(200);
	});

	it("counts other projects' work, also unscheduled and overdue", async () => {
		const mine = await taskIn("Sprint work");
		await assign(mine, h.budi);
		const other = await h.insertProject("Other");
		await h.setEnabled(true, other);
		const loose = await h.task("Loose", { projectId: other });
		const late = await h.task("Late", { projectId: other });
		await give(loose, h.budi, 90);
		await give(late, h.budi, 30);
		await q("UPDATE cards SET due_date = $2 WHERE id = $1", [
			late.id,
			day(-30),
		]);
		await start();

		expect(await memberOf(h.budi)).toMatchObject({
			plannedMinutes: 0,
			unscheduledMinutes: 90,
			overdueMinutes: 30,
			unestimated: 1,
		});
	});

	it("lists people with open work only, also through a Subtask", async () => {
		const finished = await taskIn("Finished");
		await assign(finished, h.citra);
		const parent = await taskIn("Parent");
		const sub = await h.subtask(parent.key, "Part");
		await q("UPDATE cards SET time_source = 'subtasks' WHERE id = $1", [
			parent.id,
		]);
		await assign(sub, h.budi);
		await start();
		await h.setSlot(finished.id, "done");

		const { members } = (await report()).capacity;
		expect(members.map((m: { userId: number }) => m.userId)).toEqual([
			h.budi.id,
		]);
	});

	it("shows with estimates off, from the start date of an early start", async () => {
		sprint = await plan(day(3), day(16));
		const task = await taskIn("Later");
		await give(task, h.budi, 500);
		await hours(h.budi, 600);
		await h.setEnabled(false);
		await start();

		const { capacity } = await report();
		expect(capacity.from).toBe(day(3));
		expect(capacity.members[0]).toMatchObject({
			plannedMinutes: 0,
			unestimated: 1,
			overloaded: false,
		});
	});

	it("turns an on-time sprint into at risk when someone is overloaded", async () => {
		sprint = await plan(day(0), day(13));
		await give(await taskIn("Big"), h.budi, 500_000);
		await hours(h.budi, 600);
		await start();
		expect((await report()).health).toMatchObject({
			state: "at_risk",
			gap: 0,
			overloaded: ["Budi"],
		});
	});

	it("says when only a weekend is left", async () => {
		// 2099-01-02 is a Friday.
		sprint = await plan("2099-01-02", "2099-01-04");
		await give(await taskIn("Open"), h.budi, 500);
		await hours(h.budi, 600);
		await start();
		const range = {
			id: sprint,
			startDate: "2099-01-02",
			endDate: "2099-01-04",
		};

		expect(await sprintCapacity(BASE, range, "2099-01-02")).toMatchObject({
			workingDays: 1,
		});
		expect(await sprintCapacity(BASE, range, "2099-01-03")).toMatchObject({
			workingDays: 0,
			members: [{ plannedMinutes: 0, overloaded: false }],
		});
	});

	it("is absent once the sprint is overdue", async () => {
		await assign(await taskIn("Open"), h.budi);
		await start();
		await q(
			"UPDATE tracker_sprints SET start_date = $2, end_date = $3 WHERE id = $1",
			[sprint, day(-10), day(-1)],
		);
		expect((await report()).capacity).toBeNull();
	});
});
