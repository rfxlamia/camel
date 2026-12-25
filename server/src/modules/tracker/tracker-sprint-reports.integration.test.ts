// #413: several sprints through their whole life, then edits and deletion.
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-sprint-reports.integration.test.ts

import request from "supertest";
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
import { createEstimateHarness } from "./estimate-harness.test-support.js";
import { q } from "./subtask-harness.test-support.js";

const BASE = 3030;
const h = createEstimateHarness(BASE, currentUser);

const ok = async (sending: Promise<request.Response>) => {
	const res = await sending;
	expect(res.body.error).toBeUndefined();
	expect(res.status).toBeLessThan(300);
	return res.body;
};
type Task = Awaited<ReturnType<typeof h.task>>;
let done: number;

const plan = async (endDate: string) =>
	(
		await ok(
			h.post(`/tracker/projects/${h.project}/sprints`, {
				startDate: "2026-01-01",
				endDate,
			}),
		)
	).id as number;
const start = (id: number) =>
	ok(h.post(`/tracker/sprints/${id}/start`, { version: 1 }));
const end = (id: number, moveTo: number | null = null) =>
	ok(h.post(`/tracker/sprints/${id}/end`, { version: 2, moveTo }));
async function estimated(title: string, minutes: number, sprintId?: number) {
	const item = await h.task(title, { projectId: h.project, sprintId });
	await h.assign(item, h.budi);
	await h.part(item, h.budi, minutes);
	return item;
}
const finish = (item: Task) =>
	ok(h.post(`/cards/${item.id}/move`, { toColumnId: done, index: 0 }));
const place = async (item: Task, sprintId: number | null) =>
	ok(
		h.patch(`/work-items/${item.key}/sprint`, {
			version: (await h.stored(item.id)).version,
			sprintId,
		}),
	);

/** Dates what the sprint logged since the last call to this day, at 20:00 UTC. */
const seen = new Map<number, number>();
async function onDay(sprint: number, day: string) {
	const rows = await q(
		`UPDATE tracker_sprint_events SET created_at = $3
		 WHERE sprint_id = $1 AND id > $2 RETURNING id`,
		[sprint, seen.get(sprint) ?? 0, `${day} 20:00Z`],
	);
	seen.set(sprint, Math.max(seen.get(sprint) ?? 0, ...rows.map((r) => r.id)));
}
const dates = (id: number, from: string, to: string, plannedEnd: string) =>
	q(
		`UPDATE tracker_sprints SET started_at = $2, ended_at = $3, end_date = $4
		 WHERE id = $1`,
		[id, `${from} 01:00Z`, `${to} 20:00Z`, plannedEnd],
	);

type Movements = Record<string, number>;
type Day = { date: string; tasks: Movements; minutes: Movements | null };
const burndown = async (id: number) =>
	(await ok(h.get(`/tracker/sprints/${id}/burndown`))) as {
		unit: string;
		endedEarly: boolean;
		start: { remaining: number; minutes: number | null };
		days: Day[];
	};
const trends = () => ok(h.get(`/tracker/projects/${h.project}/sprint-trends`));
const total = (days: Day[], unit: "tasks" | "minutes") =>
	Object.fromEntries(
		[
			"completed",
			"added",
			"removed",
			"canceled",
			"reopened",
			"reestimated",
		].map((key) => [key, days.reduce((sum, day) => sum + day[unit]![key], 0)]),
	);
/** Each day is the one before it, moved by what happened. */
function addsUp(from: number, days: Day[], unit: "tasks" | "minutes") {
	let remaining = from;
	for (const day of days) {
		const m = day[unit]!;
		remaining +=
			m.added +
			m.reopened +
			m.reestimated -
			m.completed -
			m.removed -
			m.canceled;
		expect(m.remaining).toBe(remaining);
	}
}

beforeEach(async () => {
	if (!process.env.RUN_INTEGRATION) return;
	await h.reset();
	seen.clear();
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

describe.skipIf(!process.env.RUN_INTEGRATION)("sprint reports", () => {
	it("stay as they were after finished Tasks are edited and deleted", async () => {
		await insertSpareColumns(h.fx.workspaceId);
		// Sprint 1: every kind of change, over four days, ended on its end date.
		const first = await plan("2099-01-01");
		const second = await plan("2099-01-01");
		const a = await estimated("A", 60, first);
		const b = await estimated("B", 30, first);
		const c = await estimated("C", 20, first);
		const d = await estimated("D", 15, first);
		const e = await estimated("E", 45, first);
		const f = await estimated("F", 10);
		await start(first);
		await onDay(first, "2026-03-02");
		await finish(a);
		await place(f, first);
		await onDay(first, "2026-03-03");
		await place(b, null);
		await h.setSlot(c.id, "canceled");
		await h.part(d, h.budi, 25, 15);
		await onDay(first, "2026-03-04");
		await finish(d);
		await onDay(first, "2026-03-05");
		await end(first, second);
		await dates(first, "2026-03-02", "2026-03-05", "2026-03-05");

		// Sprint 2: finishes what was carried, reopens one, and ends early.
		await start(second);
		await onDay(second, "2026-03-09");
		await finish(e);
		await finish(f);
		await onDay(second, "2026-03-10");
		await h.setSlot(f.id, "todo");
		await onDay(second, "2026-03-11");
		await end(second);
		await dates(second, "2026-03-09", "2026-03-11", "2026-03-20");

		// Sprint 3: estimates exist, but are off all the while it runs.
		const third = await plan("2099-01-01");
		const g = await estimated("G", 30, third);
		await h.setEnabled(false);
		await start(third);
		expect(await burndown(third)).toMatchObject({
			unit: "tasks",
			start: { remaining: 1, minutes: null },
		});
		await finish(g);
		await onDay(third, "2026-03-24");
		await end(third);
		await dates(third, "2026-03-23", "2026-03-25", "2026-03-25");
		await h.setEnabled(true);

		const ids = [first, second, third];
		const snapshot = async () => ({
			trends: await trends(),
			burndowns: await Promise.all(ids.map(burndown)),
		});
		const before = await snapshot();
		const [one, two, three] = before.burndowns;

		expect(one.start).toMatchObject({ remaining: 5, minutes: 170 });
		expect(one.days.map((day) => day.date)).toEqual([
			"2026-03-02",
			"2026-03-03",
			"2026-03-04",
			"2026-03-05",
		]);
		expect(total(one.days, "tasks")).toEqual({
			completed: 2,
			added: 1,
			removed: 1,
			canceled: 1,
			reopened: 0,
			reestimated: 0,
		});
		expect(total(one.days, "minutes")).toEqual({
			completed: 85,
			added: 10,
			removed: 30,
			canceled: 20,
			reopened: 0,
			reestimated: 10,
		});
		expect(one.days.map((day) => day.minutes!.remaining)).toEqual([
			170, 120, 80, 55,
		]);
		expect(total(two.days, "tasks")).toMatchObject({
			completed: 2,
			reopened: 1,
		});
		expect(total(two.days, "minutes")).toMatchObject({
			completed: 55,
			reopened: 10,
		});
		expect(two.endedEarly).toBe(true);
		expect(two.days.at(-1)!.date).toBe("2026-03-11");
		expect(three).toMatchObject({ unit: "tasks", endedEarly: false });
		expect(total(three.days, "tasks")).toMatchObject({ completed: 1 });
		expect(before.trends.sprints).toMatchObject([
			{ completed: 2, endedEarly: false, effort: { minutes: 85 } },
			{ completed: 1, endedEarly: true, effort: { minutes: 45 } },
			{ completed: 1, endedEarly: false, effort: null },
		]);
		expect(before.trends.average).toEqual({
			sprints: 2,
			tasks: 1.5,
			timeSprints: 1,
			minutes: 85,
			missing: 0,
		});
		for (const report of before.burndowns) {
			addsUp(report.start.remaining, report.days, "tasks");
			if (report.unit === "time") {
				addsUp(report.start.minutes!, report.days, "minutes");
			}
		}

		await ok(h.patch(`/cards/${a.id}`, { title: "Changed" }));
		await h.setSlot(a.id, "todo");
		h.as(h.budi);
		await h.part(e, h.budi, 500, 45);
		h.as(h.maya);
		await ok(
			h.confirmedPatch(`/cards/${d.id}`, {
				projectId: await h.insertProject("Other"),
			}),
		);
		expect((await request(h.app).delete(h.at(`/cards/${e.id}`))).status).toBe(
			204,
		);
		// Deleting the column deletes the Tasks still in it.
		expect(
			(await deleteColumnAndCards(h.app, h.at(`/columns/${done}`))).status,
		).toBe(204);
		expect(
			await q("SELECT 1 FROM cards WHERE id = $1 AND deleted_at IS NULL", [
				g.id,
			]),
		).toEqual([]);
		// Every row is at 20:00 UTC, which is the next day in Tokyo.
		await q(
			`INSERT INTO workspace_settings (workspace_id, timezone)
			 VALUES ($1, 'Asia/Tokyo')`,
			[BASE],
		);
		await q("UPDATE workspaces SET name = 'Zebra Yard' WHERE id = $1", [BASE]);
		expect(await snapshot()).toEqual(before);

		await h.setEnabled(false);
		const off = await snapshot();
		expect(off.burndowns).toEqual(before.burndowns);
		expect(off.trends.sprints).toMatchObject([
			{ completed: 2, effort: null },
			{ completed: 1, effort: null },
			{ completed: 1, effort: null },
		]);
		expect(off.trends.average).toMatchObject({ tasks: 1.5, minutes: null });
		await h.setEnabled(true);
		expect(await snapshot()).toEqual(before);
	});
});
