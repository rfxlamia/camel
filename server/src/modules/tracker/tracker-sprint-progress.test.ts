import { describe, expect, it } from "vitest";
import {
	commitment,
	sprintDays,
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
