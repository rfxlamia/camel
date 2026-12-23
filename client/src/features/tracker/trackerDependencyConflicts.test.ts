// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
	conflictText,
	findConflicts,
	linkConflictText,
} from "./trackerDependencyConflicts";
import type { WorkItem } from "./trackerTypes";

const task = (
	id: number,
	start: string | null,
	end: string | null = start,
	patch: object = {},
) =>
	({
		id,
		key: `CA-${id}`,
		title: `Task ${id}`,
		source: "tracker",
		startDate: start,
		endDate: end,
		status: { category: "backlog" },
		...patch,
	}) as unknown as WorkItem;
const conflicts = (predecessor: WorkItem, successor: WorkItem) =>
	findConflicts(
		[successor, predecessor],
		[{ predecessorId: predecessor.id, successorId: successor.id }],
	).length;

describe("findConflicts", () => {
	const design = task(1, "2026-12-08", "2026-12-10");

	it.each([
		["the day before", "2026-12-09", 1],
		["the same day", "2026-12-10", 1],
		["the next day", "2026-12-11", 0],
	])("successor starting %s the end", (_name, start, count) => {
		expect(conflicts(design, task(2, start, "2026-12-20"))).toBe(count);
	});

	it("treats one date as a one-day task", () => {
		expect(conflicts(task(1, null, "2026-12-10"), task(2, "2026-12-10"))).toBe(
			1,
		);
		expect(
			conflicts(task(1, "2026-12-10", null), task(2, null, "2026-12-11")),
		).toBe(0);
	});

	it("never marks a task without dates", () => {
		expect(conflicts(design, task(2, null))).toBe(0);
		expect(conflicts(task(1, null), task(2, "2026-12-01"))).toBe(0);
	});

	it("runs a board card from its start date to its due date", () => {
		const card = task(1, "2026-12-01", null, {
			source: "board",
			dueDate: "2026-12-10",
		});
		expect(conflicts(card, task(2, "2026-12-10"))).toBe(1);
		expect(conflicts(card, task(2, "2026-12-11"))).toBe(0);
	});

	it.each(["completed", "canceled"])("leaves out %s tasks", (category) => {
		const closed = { status: { category } };
		const early = "2026-12-09";
		expect(
			conflicts({ ...design, ...closed } as WorkItem, task(2, early)),
		).toBe(0);
		expect(conflicts(design, task(2, early, early, closed))).toBe(0);
	});

	it.each([null, undefined])("marks a status with category %s", (category) => {
		expect(
			conflicts(
				design,
				task(2, "2026-12-09", undefined, { status: { category } }),
			),
		).toBe(1);
	});

	it("ignores a link to a task that is not listed", () => {
		expect(
			findConflicts([design], [{ predecessorId: 1, successorId: 9 }]),
		).toEqual([]);
	});
});

describe("conflict text", () => {
	const [a, b, c] = [1, 2, 3].map((id) => task(id, "2026-12-08", "2026-12-10"));

	it("names every predecessor", () => {
		expect(conflictText([a])).toBe(
			"Starts on or before the day CA-1 Task 1 ends",
		);
		expect(conflictText([a, b, c])).toBe(
			"Starts on or before the day CA-1 Task 1, CA-2 Task 2 and CA-3 Task 3 end",
		);
	});

	it("gives both dates of a link", () => {
		expect(linkConflictText(a, b)).toBe(
			"Dates conflict: CA-2 starts Dec 8, CA-1 ends Dec 10.",
		);
	});
});
