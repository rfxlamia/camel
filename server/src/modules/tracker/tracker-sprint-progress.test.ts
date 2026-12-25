import { describe, expect, it } from "vitest";
import {
	commitment,
	effortProgress,
	sprintDays,
	sprintHealth,
	taskProgress,
} from "./tracker-sprint-progress.js";

describe("sprintDays", () => {
	const days = (today: string) => sprintDays("2026-03-02", "2026-03-11", today);

	it("has no day behind it on the first day", () => {
		expect(days("2026-03-02")).toEqual({
			total: 10,
			elapsed: 0,
			remaining: 10,
			overdueBy: 0,
		});
	});

	it("still has one day left on the end date", () => {
		expect(days("2026-03-11")).toEqual({
			total: 10,
			elapsed: 9,
			remaining: 1,
			overdueBy: 0,
		});
	});

	it("is overdue from the day after the end date", () => {
		expect(days("2026-03-12")).toEqual({
			total: 10,
			elapsed: 10,
			remaining: 0,
			overdueBy: 1,
		});
		expect(days("2026-04-01")).toMatchObject({ elapsed: 10, overdueBy: 21 });
	});

	it("counts no more than its own days when started early", () => {
		expect(days("2026-02-20")).toEqual({
			total: 10,
			elapsed: 0,
			remaining: 10,
			overdueBy: 0,
		});
	});

	it("handles a single day", () => {
		expect(sprintDays("2026-03-02", "2026-03-02", "2026-03-02")).toEqual({
			total: 1,
			elapsed: 0,
			remaining: 1,
			overdueBy: 0,
		});
	});

	it("counts calendar days across a clock change and a month end", () => {
		expect(sprintDays("2026-03-28", "2026-04-03", "2026-03-30")).toEqual({
			total: 7,
			elapsed: 2,
			remaining: 5,
			overdueBy: 0,
		});
	});
});

describe("taskProgress", () => {
	const tasks = (...categories: (string | null)[]) =>
		categories.map((category) => ({ category }));

	it("leaves canceled Tasks out and rounds down", () => {
		expect(
			taskProgress(tasks("completed", "completed", "started", "canceled")),
		).toEqual({ eligible: 3, completed: 2, percent: 66 });
	});

	it("has no percentage without eligible Tasks", () => {
		const none = { eligible: 0, completed: 0, percent: null };
		expect(taskProgress([])).toEqual(none);
		expect(taskProgress(tasks("canceled"))).toEqual(none);
	});

	it("is 100 only when every Task is completed", () => {
		const almost = [...Array(199).fill("completed"), "started"];
		expect(taskProgress(tasks(...almost)).percent).toBe(99);
		expect(taskProgress(tasks("completed", null)).percent).toBe(50);
	});
});

describe("commitment", () => {
	const task = (id: number, category: string | null = "started") => ({
		id,
		category,
	});

	it("splits the committed Tasks and counts the others as added", () => {
		const now = [task(1, "completed"), task(2, "canceled"), task(3), task(9)];
		expect(commitment([1, 2, 3, 4], now)).toEqual({
			committed: 4,
			completed: 1,
			canceled: 1,
			removed: 1,
			added: 1,
		});
	});

	it("does not count a completed Task that was added as committed work", () => {
		expect(commitment([], [task(1, "completed")])).toEqual({
			committed: 0,
			completed: 0,
			canceled: 0,
			removed: 0,
			added: 1,
		});
	});
});

describe("effortProgress", () => {
	const task = (
		category: string,
		minutes: number | null,
		missing = minutes === null ? 1 : 0,
	) => ({ category, estimate: { minutes, missing } });

	it("sums the known time of eligible Tasks and rounds down", () => {
		expect(
			effortProgress([
				task("completed", 60),
				task("started", 120, 1),
				task("canceled", 600),
				task("started", null),
			]),
		).toEqual({ doneMinutes: 60, totalMinutes: 180, missing: 2, percent: 33 });
	});

	it("has nothing done when the completed Tasks are unestimated", () => {
		expect(
			effortProgress([task("completed", null), task("started", 30)]),
		).toEqual({ doneMinutes: 0, totalMinutes: 30, missing: 1, percent: 0 });
	});

	it("has no percentage when the total is zero or unknown", () => {
		expect(effortProgress([task("completed", 0)])).toEqual({
			doneMinutes: 0,
			totalMinutes: 0,
			missing: 0,
			percent: null,
		});
		expect(effortProgress([{ category: "completed" }])).toEqual({
			doneMinutes: 0,
			totalMinutes: null,
			missing: 1,
			percent: null,
		});
	});
});

describe("sprintHealth", () => {
	/** A 100 day sprint, so that elapsed days are the time percentage. */
	const health = (
		elapsed: number,
		completed: number,
		{ eligible = 100, overdueBy = 0, overloaded = [] as string[] } = {},
	) =>
		sprintHealth({
			days: { total: 100, elapsed, remaining: 100 - elapsed, overdueBy },
			progress: {
				eligible,
				completed,
				percent: eligible > 0 ? Math.floor((completed * 100) / eligible) : null,
			},
			overloaded,
		});

	it.each([
		[10, "on_track"],
		[11, "at_risk"],
		[25, "at_risk"],
		[26, "off_track"],
	])("a gap of %i points is %s", (gap, state) => {
		expect(health(50, 50 - gap)).toMatchObject({ state, gap });
	});

	it("is on track when ahead of time", () => {
		expect(health(20, 60)).toMatchObject({ state: "on_track", gap: -40 });
	});

	it("is at risk when someone is overloaded, unless it is worse", () => {
		const overloaded = ["Ana"];
		expect(health(50, 50, { overloaded }).state).toBe("at_risk");
		expect(health(50, 0, { overloaded }).state).toBe("off_track");
	});

	it("is off track when overdue with open Tasks only", () => {
		const late = { overdueBy: 1 };
		expect(health(100, 95, late)).toMatchObject({
			state: "off_track",
			gap: 5,
			openTasks: 5,
		});
		expect(health(100, 100, late).state).toBe("on_track");
	});

	it("has too little to judge without eligible Tasks", () => {
		expect(
			health(100, 0, { eligible: 0, overdueBy: 3, overloaded: ["Ana"] }),
		).toEqual({
			state: "insufficient_data",
			timePercent: 100,
			gap: null,
			openTasks: 0,
			overloaded: ["Ana"],
		});
	});
});
