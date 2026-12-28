// @vitest-environment node
import { describe, expect, it } from "vitest";
import { MAX_ROWS, visibleRows, workloadRows } from "./dailyWorkloadRows";
import {
	burndownOf as sprint,
	steadyDays as steady,
} from "./sprintBurndown.test-support";
import type { BurndownMovements, SprintBurndown } from "./trackerSprintApi";

const moved = (changes: Partial<BurndownMovements>): BurndownMovements => ({
	remaining: 0,
	added: 0,
	removed: 0,
	completed: 0,
	reopened: 0,
	canceled: 0,
	reestimated: 0,
	...changes,
});

const spans = (data: SprintBurndown) =>
	workloadRows(data).map(({ from, to }) => [from, to]);

describe("workloadRows", () => {
	it("keeps a sprint of steady days to one row", () => {
		expect(spans(sprint(steady(30)))).toEqual([[0, 29]]);
	});

	it("keeps every day that changes the scope on its own row", () => {
		const data = sprint([
			...steady(8),
			{ added: 2, completed: 1 },
			...steady(7),
			{ reopened: 1, completed: 1 },
			...steady(6),
			{ canceled: 1, completed: 1 },
			...steady(6),
		]);
		expect(data.days).toHaveLength(30);
		expect(spans(data)).toEqual([
			[0, 7],
			[8, 8],
			[9, 15],
			[16, 16],
			[17, 22],
			[23, 23],
			[24, 29],
		]);
	});

	it("does not merge a steady day with a different pace", () => {
		expect(spans(sprint([...steady(3), ...steady(2, 2)]))).toEqual([
			[0, 2],
			[3, 4],
		]);
	});

	it("merges days without any change into their own run", () => {
		expect(spans(sprint([...steady(2, 0), ...steady(2)]))).toEqual([
			[0, 1],
			[2, 3],
		]);
	});

	it("leaves a lone steady day as a single-day row", () => {
		expect(
			spans(sprint([{ added: 1 }, { completed: 1 }, { removed: 1 }])),
		).toEqual([
			[0, 0],
			[1, 1],
			[2, 2],
		]);
	});

	it("treats removed, canceled and re-estimated days as scope changes", () => {
		for (const change of [{ removed: 1 }, { canceled: 1 }, { reestimated: 1 }])
			expect(spans(sprint([...steady(2), change, ...steady(2)]))).toEqual([
				[0, 1],
				[2, 2],
				[3, 4],
			]);
	});

	it("breaks a run where the unestimated count changes", () => {
		const data = sprint([
			{ completed: 1, unestimated: 2 },
			{ completed: 1, unestimated: 2 },
			{ completed: 1, unestimated: 1 },
			{ completed: 1, unestimated: 1 },
		]);
		data.start.unestimated = 2;
		// Day 3 is the day the count changed, so it stands alone.
		expect(spans(data)).toEqual([
			[0, 1],
			[2, 2],
			[3, 3],
		]);
	});

	it("checks the first day against the unestimated count at the start", () => {
		const data = sprint([
			{ completed: 1, unestimated: 1 },
			{ completed: 1, unestimated: 1 },
		]);
		data.start.unestimated = 3;
		expect(spans(data)).toEqual([
			[0, 0],
			[1, 1],
		]);
	});

	it("also separates days whose Task counts differ in hours", () => {
		const data = sprint([...steady(2), ...steady(2)], { unit: "time" });
		data.days[2].minutes = moved({ remaining: 0, completed: 1 });
		data.days[2].tasks = moved({ remaining: 0, completed: 2 });
		data.days[3].minutes = moved({ remaining: 0, completed: 1 });
		data.days[3].tasks = moved({ remaining: 0, completed: 2 });
		expect(spans(data)).toEqual([
			[0, 1],
			[2, 3],
		]);
	});

	it("returns no rows for no days", () => {
		expect(workloadRows(sprint([]))).toEqual([]);
	});
});

describe("visibleRows", () => {
	it("shows the most recent rows in chronological order", () => {
		const rows = Array.from({ length: 9 }, (_, i) => ({ from: i, to: i }));
		const shown = visibleRows(rows);
		expect(shown).toHaveLength(MAX_ROWS);
		expect(shown[0].from).toBe(9 - MAX_ROWS);
		expect(shown.at(-1)?.to).toBe(8);
	});

	it("shows all rows when there are few", () => {
		const rows = [{ from: 0, to: 1 }];
		expect(visibleRows(rows)).toEqual(rows);
	});
});
