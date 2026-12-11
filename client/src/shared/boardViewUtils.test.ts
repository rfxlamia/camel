// @vitest-environment node

import { afterEach, describe, expect, it, vi } from "vitest";
import type { Card } from "../types";
import {
	assigneeInitials,
	formatDueDate,
	formatDueRange,
	isCardDone,
	isDueOverdue,
	todayISODate,
} from "./boardViewUtils";

function card(partial: Partial<Card> = {}): Card {
	return {
		id: 1,
		columnId: 1,
		title: "T",
		description: "",
		position: 0,
		version: 1,
		createdAt: "2026-08-01T00:00:00.000Z",
		updatedAt: "2026-08-01T00:00:00.000Z",
		startedAt: null,
		doneAt: null,
		dueDate: null,
		assignees: [],
		...partial,
	};
}

describe("boardViewUtils", () => {
	afterEach(() => vi.useRealTimers());

	it("isCardDone uses doneAt only", () => {
		expect(isCardDone(card({ doneAt: "2026-08-01T00:00:00Z" }))).toBe(true);
		expect(isCardDone(card({ doneAt: null }))).toBe(false);
	});

	it("isDueOverdue is false when done even if past due", () => {
		vi.setSystemTime(new Date("2026-08-03T12:00:00"));
		expect(
			isDueOverdue(
				card({ dueDate: "2026-08-01", doneAt: "2026-08-02T00:00:00Z" }),
			),
		).toBe(false);
	});

	it("isDueOverdue is true when not done and past due", () => {
		vi.setSystemTime(new Date("2026-08-03T12:00:00"));
		expect(isDueOverdue(card({ dueDate: "2026-08-01", doneAt: null }))).toBe(
			true,
		);
	});

	it("todayISODate returns local YYYY-MM-DD", () => {
		vi.setSystemTime(new Date("2026-08-03T12:00:00"));
		expect(todayISODate()).toBe("2026-08-03");
	});

	it("formatDueDate renders month and day without timezone shift", () => {
		expect(formatDueDate("2026-06-21")).toBe("Jun 21");
	});

	it("formatDueRange joins two days and collapses one day", () => {
		expect(formatDueRange("2026-12-08", "2026-12-10")).toBe("Dec 8 – Dec 10");
		expect(formatDueRange("2026-12-08", "2026-12-08")).toBe("Dec 8");
		expect(formatDueRange("2026-12-08", null)).toBe("Dec 8");
		expect(formatDueRange(null, "2026-12-10")).toBe("Dec 10");
		expect(formatDueRange(null, null)).toBe(null);
	});

	it("assigneeInitials derives avatar initials", () => {
		expect(assigneeInitials("Jane Doe")).toBe("JD");
		expect(assigneeInitials("cher")).toBe("CH");
	});
});

it("environment contract: node without DOM", () => {
	expect(typeof window).toBe("undefined");
	expect(typeof document).toBe("undefined");
	expect(process.env.NODE_ENV).toBe("test");
});
