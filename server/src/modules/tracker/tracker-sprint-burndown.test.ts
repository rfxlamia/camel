import { describe, expect, it } from "vitest";
import { type BurndownRow, burndown } from "./tracker-sprint-burndown.js";

const DAY1 = "2026-03-02";
const DAY2 = "2026-03-03";
const DAY3 = "2026-03-04";

const row = (
	cardId: number,
	kind: BurndownRow["kind"],
	day = DAY1,
	minutes: number | null = null,
	missing: number | null = null,
): BurndownRow => ({ cardId, kind, day, minutes, missing });

const run = (rows: BurndownRow[], endDay = DAY3, estimated = false) =>
	burndown(rows, { startDay: DAY1, endDay, estimated });

const none = {
	added: 0,
	removed: 0,
	completed: 0,
	reopened: 0,
	canceled: 0,
	reestimated: 0,
};

describe("burndown", () => {
	it("starts with the original scope and has one entry per day", () => {
		const result = run([row(1, "in_scope"), row(2, "in_scope")]);
		expect(result.start).toEqual({
			remaining: 2,
			minutes: null,
			unestimated: null,
		});
		expect(result.days.map((day) => day.date)).toEqual([DAY1, DAY2, DAY3]);
		expect(result.days[2].tasks).toEqual({ remaining: 2, ...none });
		expect(result.days[2].minutes).toBeNull();
	});

	it("separates completed work from scope changes, by day", () => {
		const { days } = run([
			row(1, "in_scope"),
			row(2, "in_scope"),
			row(3, "in_scope"),
			row(1, "completed", DAY1),
			row(4, "added", DAY2),
			row(2, "removed", DAY2),
			row(3, "canceled", DAY3),
			row(1, "reopened", DAY3),
		]);
		expect(days[0].tasks).toEqual({ ...none, completed: 1, remaining: 2 });
		expect(days[1].tasks).toEqual({
			...none,
			added: 1,
			removed: 1,
			remaining: 2,
		});
		expect(days[2].tasks).toEqual({
			...none,
			canceled: 1,
			reopened: 1,
			remaining: 2,
		});
	});

	it("moves a Task between completed and canceled without changing remaining", () => {
		const { days } = run([
			row(1, "in_scope"),
			row(1, "completed", DAY1),
			row(1, "canceled", DAY2),
			row(1, "completed", DAY3),
		]);
		expect(days[1].tasks).toEqual({
			...none,
			reopened: 1,
			canceled: 1,
			remaining: 0,
		});
		expect(days[2].tasks).toEqual({
			...none,
			reopened: 1,
			completed: 1,
			remaining: 0,
		});
	});

	it("takes a removed completed Task out of the result, not a canceled one", () => {
		const { days } = run([
			row(1, "in_scope"),
			row(2, "in_scope"),
			row(1, "completed"),
			row(2, "canceled"),
			row(1, "removed", DAY2),
			row(2, "removed", DAY3),
		]);
		expect(days[1].tasks).toEqual({
			...none,
			reopened: 1,
			removed: 1,
			remaining: 0,
		});
		expect(days[2].tasks).toEqual({ ...none, remaining: 0 });
	});

	it("counts a Task removed and added again", () => {
		const { days } = run([
			row(1, "in_scope"),
			row(1, "removed", DAY2),
			row(1, "added", DAY3, null, 1),
		]);
		expect(days.map((day) => day.tasks.remaining)).toEqual([1, 0, 1]);
		expect(days[2].tasks.added).toBe(1);
	});

	it("counts known minutes of open Tasks and how many are not estimated", () => {
		const result = run(
			[
				row(1, "in_scope", DAY1, 60, 0),
				row(2, "in_scope", DAY1, null, 1),
				row(3, "in_scope", DAY1, 30, 1),
				// Unknown becomes known, then grows.
				row(2, "estimated", DAY2, 120, 0),
				row(1, "completed", DAY2),
				// Re-estimating a completed Task moves nothing until it is open.
				row(1, "estimated", DAY3, 90, 0),
				row(1, "reopened", DAY3),
			],
			DAY3,
			true,
		);
		expect(result.start).toEqual({
			remaining: 3,
			minutes: 90,
			unestimated: 2,
		});
		expect(result.days[1].minutes).toEqual({
			...none,
			reestimated: 120,
			completed: 60,
			remaining: 150,
		});
		expect(result.days[1].unestimated).toBe(1);
		expect(result.days[2].minutes).toEqual({
			...none,
			reopened: 90,
			remaining: 240,
		});
	});

	it("counts a save that completes and re-estimates with the old estimate", () => {
		const { days } = run(
			[
				row(1, "in_scope", DAY1, 60, 0),
				row(1, "completed", DAY2),
				row(1, "estimated", DAY2, 500, 0),
			],
			DAY3,
			true,
		);
		expect(days[1].minutes).toEqual({
			...none,
			completed: 60,
			remaining: 0,
		});
	});

	it("adds no day and no movement for the rows written at the end", () => {
		const { days } = run(
			[
				row(1, "in_scope"),
				row(2, "in_scope"),
				row(1, "completed"),
				// Written after the recorded end, past midnight.
				row(1, "closed", DAY3),
				row(2, "moved_on", DAY3),
				row(2, "estimated", DAY3, 60, 0),
			],
			DAY2,
			true,
		);
		expect(days.map((day) => day.date)).toEqual([DAY1, DAY2]);
		expect(days[1].tasks).toEqual({ ...none, remaining: 1 });
		expect(days[1].minutes).toEqual({ ...none, remaining: 0 });
	});

	it("lets the history's outcome hold on the last day", () => {
		const { days } = run([
			row(1, "in_scope"),
			row(2, "in_scope"),
			row(1, "completed"),
			// Open at the end although the log says completed, and the reverse.
			row(1, "moved_on", DAY3),
			row(2, "closed", DAY3),
		]);
		expect(days[2].tasks).toEqual({
			...none,
			reopened: 1,
			completed: 1,
			remaining: 1,
		});
	});

	it("never lets a day go back or leave the sprint's days", () => {
		const { days } = run([
			row(1, "in_scope", "2026-03-01"),
			row(2, "added", DAY3),
			row(1, "completed", DAY2),
			row(3, "added", "2026-03-09"),
		]);
		expect(days.map((day) => day.tasks.completed)).toEqual([0, 0, 1]);
		expect(days[2].tasks.added).toBe(2);
	});
});
