import { describe, expect, it } from "vitest";
import { summarizeMyWork } from "./myWorkSummaryCounts";
import { item } from "./myWorkTestSupport";

// Wednesday 2026-12-09 12:00 in Asia/Jakarta (UTC+7).
const NOW = new Date("2026-12-09T05:00:00.000Z");

function due(id: number, endDate: string | null, category = "backlog") {
	return item(id, category, { endDate });
}

describe("summarizeMyWork", () => {
	it("counts today, this week through Sunday, and overdue separately", () => {
		const summary = summarizeMyWork(
			[
				due(1, "2026-12-08"), // overdue
				due(2, "2026-12-09"), // today
				due(3, "2026-12-13"), // Sunday
				due(4, "2026-12-14"), // next Monday
				due(5, null),
			],
			NOW,
		);
		expect(summary).toMatchObject({
			overdue: 1,
			dueToday: 1,
			dueThisWeek: 2,
		});
	});

	it("ends the week today when today is Sunday", () => {
		const sunday = new Date("2026-12-13T05:00:00.000Z");
		const summary = summarizeMyWork(
			[due(1, "2026-12-13"), due(2, "2026-12-14")],
			sunday,
		);
		expect(summary.dueThisWeek).toBe(1);
		expect(summary.dueToday).toBe(1);
	});

	it("rolls the week over a year boundary", () => {
		const wednesday = new Date("2026-12-30T05:00:00.000Z");
		const summary = summarizeMyWork(
			[due(1, "2027-01-03"), due(2, "2027-01-04")],
			wednesday,
		);
		expect(summary.dueThisWeek).toBe(1);
	});

	it("uses each item's workspace timezone for today", () => {
		// 2026-12-13T20:00Z is Monday 03:00 in Jakarta but still Sunday in UTC.
		const instant = new Date("2026-12-13T20:00:00.000Z");
		const utcItem = item(1, "backlog", {
			endDate: "2026-12-14",
			workspace: { id: 2, name: "Utc", timezone: "UTC" },
			workspaceId: 2,
		});
		const jakartaItem = item(2, "backlog", { endDate: "2026-12-14" });
		const summary = summarizeMyWork([utcItem, jakartaItem], instant);
		expect(summary.dueThisWeek).toBe(1);
		expect(summary.dueToday).toBe(1);
	});

	it("ignores finished work and invalid dates, and counts groups", () => {
		const summary = summarizeMyWork(
			[
				due(1, "2026-12-09", "completed"),
				due(2, "2026-12-08", "canceled"),
				due(3, "not-a-date", "started"),
				due(4, null, "started"),
				due(5, null, "backlog"),
			],
			NOW,
		);
		expect(summary).toEqual({
			dueThisWeek: 0,
			dueToday: 0,
			overdue: 0,
			inProgress: 2,
			notStarted: 1,
		});
	});
});
