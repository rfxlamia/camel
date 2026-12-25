import { describe, expect, it } from "vitest";
import {
	countWorkingDays,
	type EffortPart,
	spreadWindow,
	summarizeCapacity,
} from "./effort.js";

/** Monday 7 to Sunday 13 December 2026. */
const WEEK = { from: "2026-12-07", to: "2026-12-13" };
const NEXT = { from: "2026-12-14", to: "2026-12-20" };
const WEDNESDAY = "2026-12-09";

function part(over: Partial<EffortPart> = {}): EffortPart {
	return {
		userId: 1,
		itemId: 10,
		taskId: 10,
		sprintId: null,
		minutes: 600,
		startDate: null,
		dueDate: null,
		sprintStartDate: null,
		sprintEndDate: null,
		...over,
	};
}

const summary = (
	parts: EffortPart[],
	period = WEEK,
	weeklyMinutes: number | null = 2400,
) =>
	summarizeCapacity(
		{ members: [{ userId: 1, weeklyMinutes }], exceptions: [], parts },
		period,
		WEDNESDAY,
	)[0];

describe("spreadWindow", () => {
	const of = (startDate: string | null, dueDate: string | null) =>
		spreadWindow(part({ startDate, dueDate }));

	it("runs from start to due", () => {
		expect(of("2026-12-08", "2026-12-16")).toEqual({
			from: "2026-12-08",
			to: "2026-12-16",
		});
	});

	it("uses the week of a single date", () => {
		const week = { from: "2026-12-07", to: "2026-12-11" };
		expect(of(null, "2026-12-09")).toEqual(week);
		expect(of("2026-12-09", null)).toEqual(week);
	});

	it("is not over before a weekend date has passed", () => {
		expect(of(null, "2026-12-12")).toEqual({
			from: "2026-12-07",
			to: "2026-12-12",
		});
	});

	it("keeps only the due date of an inverted or weekend-only range", () => {
		const week = { from: "2026-12-07", to: "2026-12-11" };
		expect(of("2026-12-30", "2026-12-09")).toEqual(week);
		expect(of("2026-12-12", "2026-12-13")).toEqual({
			from: "2026-12-07",
			to: "2026-12-13",
		});
	});

	it("falls back to the sprint, also one with a single date", () => {
		expect(
			spreadWindow(
				part({ sprintStartDate: "2026-12-01", sprintEndDate: "2026-12-14" }),
			),
		).toEqual({ from: "2026-12-01", to: "2026-12-14" });
		expect(spreadWindow(part({ sprintEndDate: "2026-12-09" }))).toEqual({
			from: "2026-12-07",
			to: "2026-12-11",
		});
		expect(spreadWindow(part())).toBeNull();
	});

	it.each([
		"9999-12-31",
		"0001-01-01",
		"20000-01-01",
		"infinity",
	])("ignores the unusable date %s", (date) => {
		expect(of(null, date)).toBeNull();
		expect(of("2026-12-09", date)).toEqual(of("2026-12-09", null));
	});
});

describe("countWorkingDays", () => {
	it("counts Monday to Friday", () => {
		expect(countWorkingDays(WEEK)).toBe(5);
		expect(countWorkingDays({ from: "2026-12-12", to: "2026-12-13" })).toBe(0);
		expect(countWorkingDays({ from: "2026-12-11", to: "2026-12-14" })).toBe(2);
		expect(countWorkingDays({ from: "2026-12-14", to: "2026-12-11" })).toBe(0);
	});
});

describe("summarizeCapacity", () => {
	it("spreads over working days and counts only the share in the period", () => {
		const parts = [part({ startDate: "2026-12-10", dueDate: "2026-12-15" })];
		expect(summary(parts).plannedMinutes).toBe(300);
		expect(summary(parts, NEXT).plannedMinutes).toBe(300);
	});

	it("puts each part in one bucket", () => {
		const result = summary([
			part({ itemId: 1, minutes: null, dueDate: "2026-12-01" }),
			part({ itemId: 2, minutes: null }),
			part({ itemId: 3, minutes: 30 }),
			part({ itemId: 4, minutes: 45, dueDate: "2026-12-01" }),
			part({ itemId: 5, minutes: 0, dueDate: "2026-12-10" }),
		]);
		expect(result).toMatchObject({
			plannedMinutes: 0,
			unscheduledMinutes: 30,
			overdueMinutes: 45,
			unestimated: 2,
		});
	});

	it("never plans overdue work again, this week or next", () => {
		const overdue = [part({ startDate: "2026-12-07", dueDate: "2026-12-08" })];
		for (const period of [WEEK, NEXT]) {
			expect(summary(overdue, period)).toMatchObject({
				plannedMinutes: 0,
				overdueMinutes: 600,
			});
		}
		// Due today is not overdue, also seen from next week.
		const today = [part({ startDate: WEDNESDAY, dueDate: WEDNESDAY })];
		expect(summary(today, NEXT).overdueMinutes).toBe(0);
		expect(summary(today).plannedMinutes).toBe(600);
	});

	it("is overloaded only strictly above configured capacity", () => {
		const week = (minutes: number) => [
			part({ minutes, startDate: "2026-12-09", dueDate: "2026-12-11" }),
		];
		expect(summary(week(2400)).overloaded).toBe(false);
		expect(summary(week(2401)).overloaded).toBe(true);
		expect(summary(week(9000), WEEK, null)).toMatchObject({
			overloaded: false,
			capacityMinutes: null,
		});
		expect(summary(week(1), WEEK, 0)).toMatchObject({
			overloaded: true,
			unavailable: true,
		});
	});

	it("keeps members apart and leaves a member without parts at 0", () => {
		const members = [
			{ userId: 1, weeklyMinutes: null },
			{ userId: 2, weeklyMinutes: null },
		];
		const [one, two] = summarizeCapacity(
			{
				members,
				exceptions: [],
				parts: [part({ userId: 2, dueDate: "2026-12-10" })],
			},
			WEEK,
			WEDNESDAY,
		);
		expect(one).toMatchObject({ userId: 1, plannedMinutes: 0, unestimated: 0 });
		expect(two).toMatchObject({ userId: 2, plannedMinutes: 600 });
	});
});
