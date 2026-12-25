// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Card, Column } from "../../types";
import {
	type BoardCardFilters,
	cardMatchesBoardFilters,
	dueThisWeekWindow,
	EMPTY_BOARD_FILTERS,
	filterColumnCards,
	hasActiveBoardFilters,
} from "./boardCardFilters";

function card(overrides: Partial<Card> = {}): Card {
	return {
		id: 1,
		columnId: 1,
		title: "Card",
		description: "",
		position: 1,
		version: 1,
		createdAt: "2026-12-01T00:00:00Z",
		updatedAt: "2026-12-01T00:00:00Z",
		startedAt: null,
		doneAt: null,
		dueDate: null,
		assignees: [],
		...overrides,
	};
}

function vocab(id: number) {
	return {
		id,
		kind: "label" as const,
		name: `L${id}`,
		position: id,
		colour: "",
	};
}

const filters = (patch: Partial<BoardCardFilters>): BoardCardFilters => ({
	...EMPTY_BOARD_FILTERS,
	...patch,
});

// Monday 2026-12-14 in Asia/Jakarta (UTC+7), still Sunday the 13th in UTC.
const JAKARTA_MONDAY = new Date("2026-12-13T18:30:00Z");
const week = dueThisWeekWindow(JAKARTA_MONDAY, "Asia/Jakarta");

describe("hasActiveBoardFilters", () => {
	it("is false for the empty filters and true once any is set", () => {
		expect(hasActiveBoardFilters(EMPTY_BOARD_FILTERS)).toBe(false);
		expect(hasActiveBoardFilters(filters({ labelId: 3 }))).toBe(true);
		expect(hasActiveBoardFilters(filters({ dueThisWeek: true }))).toBe(true);
	});
});

describe("cardMatchesBoardFilters", () => {
	it("matches cards of the chosen sprint only (#409)", () => {
		const inSprint = filters({ sprintId: 61 });
		expect(hasActiveBoardFilters(inSprint)).toBe(true);
		const matches = (sprintId?: number | null) =>
			cardMatchesBoardFilters(card({ sprintId }), inSprint, null);
		expect([61, 62, null, undefined].map(matches)).toEqual([
			true,
			false,
			false,
			false,
		]);
	});

	it("matches every card when no filter is set", () => {
		expect(cardMatchesBoardFilters(card(), EMPTY_BOARD_FILTERS, null)).toBe(
			true,
		);
	});

	it("matches a label that is one of several on the card", () => {
		const c = card({ labels: [vocab(1), vocab(2)] });
		expect(cardMatchesBoardFilters(c, filters({ labelId: 2 }), week)).toBe(
			true,
		);
		expect(cardMatchesBoardFilters(c, filters({ labelId: 9 }), week)).toBe(
			false,
		);
		expect(cardMatchesBoardFilters(card(), filters({ labelId: 2 }), week)).toBe(
			false,
		);
	});

	it("matches an assignee that is one of several on the card", () => {
		const c = card({
			assignees: [
				{ id: 4, username: "a", displayName: "A" },
				{ id: 5, username: "b", displayName: "B" },
			],
		});
		expect(cardMatchesBoardFilters(c, filters({ assigneeId: 5 }), week)).toBe(
			true,
		);
		expect(
			cardMatchesBoardFilters(card(), filters({ assigneeId: 5 }), week),
		).toBe(false);
	});

	it("matches the card's project", () => {
		expect(
			cardMatchesBoardFilters(
				card({ projectId: 7 }),
				filters({ projectId: 7 }),
				week,
			),
		).toBe(true);
		expect(
			cardMatchesBoardFilters(card(), filters({ projectId: 7 }), week),
		).toBe(false);
	});

	it("requires every active filter to match", () => {
		const c = card({ labels: [vocab(1)], projectId: 7 });
		expect(
			cardMatchesBoardFilters(c, filters({ labelId: 1, projectId: 7 }), week),
		).toBe(true);
		expect(
			cardMatchesBoardFilters(c, filters({ labelId: 1, projectId: 8 }), week),
		).toBe(false);
	});

	it("matches due dates from workspace-local today through Sunday", () => {
		const due = filters({ dueThisWeek: true });
		const at = (dueDate: string | null) =>
			cardMatchesBoardFilters(card({ dueDate }), due, week);
		expect(at("2026-12-14")).toBe(true);
		expect(at("2026-12-20")).toBe(true);
		expect(at("2026-12-21")).toBe(false);
		expect(at("2026-12-13")).toBe(false);
		expect(at(null)).toBe(false);
	});

	it("reads the due date of a task without a column from its end date (#490)", () => {
		const due = filters({ dueThisWeek: true });
		const at = (dates: { dueDate?: string; endDate: string | null }) =>
			cardMatchesBoardFilters({ assignees: [], ...dates }, due, week);
		expect(at({ endDate: "2026-12-15" })).toBe(true);
		expect(at({ endDate: "2026-12-21" })).toBe(false);
		expect(at({ endDate: null })).toBe(false);
		expect(at({ dueDate: "2026-12-21", endDate: "2026-12-15" })).toBe(false);
	});

	it("keeps done cards in Due this week (the issue doesn't exclude them)", () => {
		const c = card({ dueDate: "2026-12-15", doneAt: "2026-12-14T01:00:00Z" });
		expect(
			cardMatchesBoardFilters(c, filters({ dueThisWeek: true }), week),
		).toBe(true);
	});

	it("matches nothing for Due this week when the window is unknown", () => {
		expect(
			cardMatchesBoardFilters(
				card({ dueDate: "2026-12-14" }),
				filters({ dueThisWeek: true }),
				null,
			),
		).toBe(false);
	});
});

describe("dueThisWeekWindow", () => {
	it("uses the workspace timezone for today", () => {
		expect(week).toEqual({ today: "2026-12-14", weekEnd: "2026-12-20" });
		expect(dueThisWeekWindow(JAKARTA_MONDAY, "UTC")).toEqual({
			today: "2026-12-13",
			weekEnd: "2026-12-13",
		});
	});

	it("falls back to UTC for a missing or invalid timezone", () => {
		const utc = { today: "2026-12-13", weekEnd: "2026-12-13" };
		expect(dueThisWeekWindow(JAKARTA_MONDAY, null)).toEqual(utc);
		expect(dueThisWeekWindow(JAKARTA_MONDAY, "Not/AZone")).toEqual(utc);
	});

	it("is null for an invalid date", () => {
		expect(dueThisWeekWindow(new Date("nope"), "UTC")).toBeNull();
	});
});

describe("filterColumnCards", () => {
	const columns = [
		{ id: 1, cards: [{ id: 1 }, { id: 2 }] },
		{ id: 2, cards: [{ id: 3 }] },
	] as unknown as Column[];

	it("returns the same columns when no filter is on", () => {
		expect(filterColumnCards(columns, undefined)).toBe(columns);
	});

	it("keeps every column but only the matching cards", () => {
		const result = filterColumnCards(columns, (card) => card.id === 2);
		expect(result.map((column) => column.id)).toEqual([1, 2]);
		expect(result.map((column) => column.cards.map((c) => c.id))).toEqual([
			[2],
			[],
		]);
		expect(columns[0].cards).toHaveLength(2);
	});
});
