import { describe, expect, it } from "vitest";
import { dragDays, shiftSpan } from "../../shared/gantt/ganttDates";
import { rescheduleChange } from "./timelineReschedule";
import type { WorkItem } from "./trackerTypes";

const span = { start: "2026-12-08", end: "2026-12-10" };

describe("shiftSpan", () => {
	it("moves both ends together", () => {
		expect(shiftSpan(span, "move", 2)).toEqual({
			start: "2026-12-10",
			end: "2026-12-12",
		});
	});

	it("moves one edge and never past the other", () => {
		expect(shiftSpan(span, "start", -2)).toEqual({
			start: "2026-12-06",
			end: "2026-12-10",
		});
		expect(shiftSpan(span, "start", 5)).toEqual({
			start: "2026-12-10",
			end: "2026-12-10",
		});
		expect(shiftSpan(span, "end", -5)).toEqual({
			start: "2026-12-08",
			end: "2026-12-08",
		});
	});
});

describe("dragDays", () => {
	it("rounds a horizontal drag to whole day columns", () => {
		expect(dragDays(100, 48)).toBe(2);
		expect(dragDays(20, 48)).toBe(0);
		expect(dragDays(-100, 48)).toBe(-2);
	});
});

function item(patch: Partial<WorkItem>): WorkItem {
	return {
		source: "tracker",
		startDate: null,
		endDate: null,
		dueDate: null,
		...patch,
	} as WorkItem;
}

describe("rescheduleChange", () => {
	it("moves a tracker item's start and end", () => {
		expect(
			rescheduleChange(
				item({ startDate: "2026-12-08", endDate: "2026-12-10" }),
				"move",
				2,
			),
		).toEqual({ startDate: "2026-12-10", endDate: "2026-12-12" });
	});

	it("moves a board card's start and due date", () => {
		expect(
			rescheduleChange(
				item({
					source: "board",
					startDate: "2026-12-08",
					dueDate: "2026-12-10",
				}),
				"move",
				-1,
			),
		).toEqual({ startDate: "2026-12-07", dueDate: "2026-12-09" });
	});

	it("keeps a lone due date alone when the bar moves", () => {
		expect(
			rescheduleChange(
				item({ source: "board", dueDate: "2026-12-10" }),
				"move",
				2,
			),
		).toEqual({ dueDate: "2026-12-12" });
	});

	it("changes only the dragged edge", () => {
		const card = item({
			source: "board",
			startDate: "2026-12-08",
			dueDate: "2026-12-10",
		});
		expect(rescheduleChange(card, "end", 1)).toEqual({
			dueDate: "2026-12-11",
		});
		expect(rescheduleChange(card, "start", 5)).toEqual({
			startDate: "2026-12-10",
		});
	});

	it("adds the missing edge when a one-day bar is stretched", () => {
		expect(
			rescheduleChange(
				item({ source: "board", dueDate: "2026-12-10" }),
				"start",
				-2,
			),
		).toEqual({ startDate: "2026-12-08" });
		expect(
			rescheduleChange(item({ startDate: "2026-12-08" }), "end", 2),
		).toEqual({ endDate: "2026-12-10" });
	});

	it("keeps the old day as the fixed edge when a one-day bar is stretched by its set edge", () => {
		expect(
			rescheduleChange(
				item({ source: "board", dueDate: "2026-12-10" }),
				"end",
				2,
			),
		).toEqual({ startDate: "2026-12-10", dueDate: "2026-12-12" });
		expect(
			rescheduleChange(item({ startDate: "2026-12-10" }), "start", -2),
		).toEqual({ startDate: "2026-12-08", endDate: "2026-12-10" });
	});

	it("returns null when nothing changes", () => {
		expect(rescheduleChange(item({ startDate: "2026-12-08" }), "move", 0)).toBe(
			null,
		);
		expect(rescheduleChange(item({}), "move", 2)).toBe(null);
		expect(
			rescheduleChange(
				item({ startDate: "2026-12-10", endDate: "2026-12-10" }),
				"start",
				3,
			),
		).toBe(null);
	});
});
