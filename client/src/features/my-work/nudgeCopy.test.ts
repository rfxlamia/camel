import { describe, expect, it } from "vitest";
import { localDateKey, nudgeCopy } from "./nudgeCopy";

// 2026-12-11 is a Friday, 2026-12-08 a Tuesday.
const TODAY = "2026-12-08";
const none = { overdue: 0, dueSoon: 0, firstDue: null, lastDue: null };

describe("nudgeCopy", () => {
	it("shows nothing without open work or a nudge", () => {
		expect(nudgeCopy(0, none, TODAY)).toBeNull();
		expect(nudgeCopy(5, null, TODAY)).toBeNull();
		expect(nudgeCopy(null, none, TODAY)).toBeNull();
	});

	it("leads with past-due work, singular and plural", () => {
		const one = {
			...none,
			overdue: 1,
			dueSoon: 2,
			firstDue: TODAY,
			lastDue: TODAY,
		};
		expect(nudgeCopy(3, one, TODAY)).toBe(
			"1 task is past due. Pick one to clear first.",
		);
		expect(nudgeCopy(4, { ...none, overdue: 4 }, TODAY)).toBe(
			"4 tasks are past due. Pick one to clear first.",
		);
	});

	it("names the day when everything due shares one date", () => {
		const friday = {
			...none,
			dueSoon: 3,
			firstDue: "2026-12-11",
			lastDue: "2026-12-11",
		};
		expect(nudgeCopy(5, friday, TODAY)).toBe(
			"3 tasks due Friday. You're on track.",
		);
		expect(nudgeCopy(5, { ...friday, dueSoon: 1 }, TODAY)).toBe(
			"1 task due Friday. You're on track.",
		);
	});

	it("uses 'by' the last day when due dates are spread out", () => {
		const spread = {
			...none,
			dueSoon: 2,
			firstDue: "2026-12-09",
			lastDue: "2026-12-14",
		};
		expect(nudgeCopy(2, spread, TODAY)).toBe(
			"2 tasks due by Monday. You're on track.",
		);
	});

	it("says today instead of the weekday", () => {
		const now = { ...none, dueSoon: 2, firstDue: TODAY, lastDue: TODAY };
		expect(nudgeCopy(2, now, TODAY)).toBe(
			"2 tasks due today. You're on track.",
		);
	});

	it("reassures when open work has no due date this week", () => {
		expect(nudgeCopy(6, none, TODAY)).toBe(
			"Nothing due this week. Nice and clear.",
		);
	});

	it("never uses emoji", () => {
		const copies = [
			nudgeCopy(1, { ...none, overdue: 1 }, TODAY),
			nudgeCopy(
				1,
				{ ...none, dueSoon: 1, firstDue: TODAY, lastDue: TODAY },
				TODAY,
			),
			nudgeCopy(1, none, TODAY),
		];
		for (const copy of copies)
			expect(copy).not.toMatch(/\p{Extended_Pictographic}/u);
	});
});

describe("localDateKey", () => {
	it("formats the browser-local calendar date", () => {
		expect(localDateKey(new Date(2026, 11, 8, 23, 59))).toBe("2026-12-08");
		expect(localDateKey(new Date(2026, 0, 3))).toBe("2026-01-03");
	});
});
