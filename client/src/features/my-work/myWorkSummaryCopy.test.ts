import { describe, expect, it } from "vitest";
import {
	heroCopy,
	MY_WORK_BUSY_THRESHOLD,
	statCopy,
} from "./myWorkSummaryCopy";
import type { MyWorkSummaryCounts } from "./myWorkSummaryCounts";

function counts(overrides: Partial<MyWorkSummaryCounts>): MyWorkSummaryCounts {
	return {
		dueThisWeek: 0,
		dueToday: 0,
		overdue: 0,
		inProgress: 0,
		notStarted: 0,
		...overrides,
	};
}

describe("heroCopy", () => {
	it("celebrates when nothing is due or late", () => {
		expect(heroCopy(counts({}))).toEqual({
			tier: "caught-up",
			title: "All caught up!",
			body: "Nothing due this week. Enjoy the calm.",
		});
	});

	it.each([1, 5])("keeps %i due tasks on track", (dueThisWeek) => {
		expect(heroCopy(counts({ dueThisWeek }))).toEqual({
			tier: "on-track",
			title: "You're on track.",
			body: "One task at a time.",
		});
	});

	it("does not call overdue-only work caught up or on track", () => {
		expect(heroCopy(counts({ overdue: 2 }))).toEqual({
			tier: "on-track",
			title: "You've got this.",
			body: "Start with what's overdue.",
		});
	});

	it("turns busy at the threshold", () => {
		expect(MY_WORK_BUSY_THRESHOLD).toBe(6);
		expect(heroCopy(counts({ dueThisWeek: 5 })).tier).toBe("on-track");
		expect(heroCopy(counts({ dueThisWeek: 4, overdue: 2 })).tier).toBe("busy");
	});

	it.each([
		[{ dueThisWeek: 6 }, "A busy week.", "Plan the days ahead."],
		[
			{ dueThisWeek: 6, dueToday: 2 },
			"A busy week.",
			"Start with what's due today.",
		],
		[
			{ dueThisWeek: 6, dueToday: 2, overdue: 1 },
			"A busy week.",
			"Start with what's overdue.",
		],
		[{ overdue: 7 }, "Lots to catch up on.", "Start with what's overdue."],
	] as const)("words a busy load accurately (%o)", (value, title, body) => {
		expect(heroCopy(counts(value))).toEqual({ tier: "busy", title, body });
	});
});

describe("statCopy", () => {
	it.each([
		["inProgress", 0, "A fresh start.", "Nothing underway yet."],
		["inProgress", 3, "In motion.", "Keep them moving."],
		["notStarted", 0, "All clear.", "Nothing waiting to start."],
		["notStarted", 1, "Let's get going.", "Ready when you are."],
	] as const)("words %s at %i", (stat, value, title, body) => {
		expect(statCopy(stat, value)).toEqual({ title, body });
	});
});
