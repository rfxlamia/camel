import { describe, expect, it } from "vitest";
import { dueTone, formatDueDate } from "./myWorkDueDate";
import { isMyWorkItemDueToday } from "./myWorkOrdering";
import { summarizeMyWork } from "./myWorkSummaryCounts";
import { item } from "./myWorkTestSupport";

// Wednesday 2026-12-09 12:00 in Asia/Jakarta (UTC+7).
const NOW = new Date("2026-12-09T05:00:00.000Z");

describe("formatDueDate", () => {
	it("formats date-only and timestamp values as a short month and day", () => {
		expect(formatDueDate("2026-12-12")).toBe("Dec 12");
		expect(formatDueDate("2026-12-12T08:00:00.000Z")).toBe("Dec 12");
	});

	it("returns null for empty or invalid values", () => {
		expect(formatDueDate(null)).toBeNull();
		expect(formatDueDate("")).toBeNull();
		expect(formatDueDate("not a date")).toBeNull();
	});
});

describe("dueTone", () => {
	it.each([
		["2026-12-08", "overdue"],
		["2026-12-09", "today"],
		["2026-12-12", "neutral"],
	] as const)("marks an unfinished item due %s as %s", (endDate, tone) => {
		expect(dueTone(item(1, "started", { endDate }), NOW)).toBe(tone);
	});

	it("returns null without a due date", () => {
		expect(dueTone(item(1, "started", { endDate: null }), NOW)).toBeNull();
	});

	it.each([
		"completed",
		"canceled",
	])("keeps a %s item neutral even when it is due today or late", (category) => {
		expect(dueTone(item(1, category, { endDate: "2026-12-09" }), NOW)).toBe(
			"neutral",
		);
		expect(dueTone(item(2, category, { endDate: "2026-12-01" }), NOW)).toBe(
			"neutral",
		);
	});

	it("uses the workspace timezone to decide today", () => {
		// 2026-12-08T20:00Z is already 2026-12-09 in Jakarta, still 12-08 in UTC.
		const instant = new Date("2026-12-08T20:00:00.000Z");
		const jakarta = item(1, "backlog", { endDate: "2026-12-09" });
		const utc = item(2, "backlog", {
			endDate: "2026-12-09",
			workspace: { id: 2, name: "Utc", timezone: "UTC" },
			workspaceId: 2,
		});
		expect(dueTone(jakarta, instant)).toBe("today");
		expect(dueTone(utc, instant)).toBe("neutral");
	});
});

describe("isMyWorkItemDueToday", () => {
	it("agrees with the summary's due-today count", () => {
		const items = [
			item(1, "backlog", { endDate: "2026-12-09" }),
			item(2, "started", { endDate: "2026-12-09" }),
			item(3, "completed", { endDate: "2026-12-09" }),
			item(4, "canceled", { endDate: "2026-12-09" }),
			item(5, "started", { endDate: "2026-12-08" }),
			item(6, "started", { endDate: null }),
		];
		const todayRows = items.filter((entry) => isMyWorkItemDueToday(entry, NOW));
		expect(todayRows.map((entry) => entry.id)).toEqual([1, 2]);
		expect(todayRows).toHaveLength(summarizeMyWork(items, NOW).dueToday);
	});
});
