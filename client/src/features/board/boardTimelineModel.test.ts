import { describe, expect, it } from "vitest";
import {
	buildBoardTimeline,
	cardDates,
	cardPercent,
} from "./boardTimelineModel";
import type { Card, Column } from "./boardTypes";

function card(patch: Partial<Card> & { id: number }): Card {
	return {
		columnId: 1,
		title: `Card ${patch.id}`,
		description: "",
		position: patch.id,
		version: 1,
		createdAt: "",
		updatedAt: "",
		startedAt: null,
		doneAt: null,
		dueDate: null,
		startDate: null,
		assignees: [],
		...patch,
	};
}

function column(patch: Partial<Column> & { id: number }): Column {
	return {
		title: `Column ${patch.id}`,
		position: patch.id,
		wipLimit: null,
		policy: "",
		isDone: false,
		isSignable: false,
		signableAssigneeId: null,
		color: null,
		cards: [],
		...patch,
	};
}

describe("cardDates", () => {
	it("spans from the start date to the due date", () => {
		expect(
			cardDates(
				card({ id: 1, startDate: "2026-12-14", dueDate: "2026-12-18" }),
			),
		).toEqual({ start: "2026-12-14", end: "2026-12-18" });
	});

	it("covers one day when only the due date is set", () => {
		expect(cardDates(card({ id: 1, dueDate: "2026-12-16" }))).toEqual({
			start: "2026-12-16",
			end: "2026-12-16",
		});
	});

	it("covers one day when only the start date is set", () => {
		expect(cardDates(card({ id: 1, startDate: "2026-12-16" }))).toEqual({
			start: "2026-12-16",
			end: "2026-12-16",
		});
	});

	it("swaps reversed dates", () => {
		expect(
			cardDates(
				card({ id: 1, startDate: "2026-12-18", dueDate: "2026-12-14" }),
			),
		).toEqual({ start: "2026-12-14", end: "2026-12-18" });
	});

	it("is null without dates", () => {
		expect(cardDates(card({ id: 1 }))).toBeNull();
		expect(cardDates(card({ id: 1, startDate: undefined }))).toBeNull();
	});
});

describe("cardPercent", () => {
	it("is 100 when the card is done", () => {
		expect(cardPercent(card({ id: 1, doneAt: "2026-12-12T00:00:00Z" }))).toBe(
			100,
		);
	});

	it("uses the checklist ratio", () => {
		expect(cardPercent(card({ id: 1, checklist: { done: 1, total: 4 } }))).toBe(
			25,
		);
	});

	it("is 0 with an empty or missing checklist", () => {
		expect(cardPercent(card({ id: 1, checklist: { done: 0, total: 0 } }))).toBe(
			0,
		);
		expect(cardPercent(card({ id: 1 }))).toBe(0);
	});
});

describe("buildBoardTimeline", () => {
	const windowStart = "2026-12-07";

	it("groups cards per column in column position order", () => {
		const groups = buildBoardTimeline(
			[
				column({ id: 2, position: 2048, title: "Done" }),
				column({ id: 1, position: 1024, title: "To do" }),
			],
			windowStart,
			14,
		);
		expect(groups.map((g) => g.column.title)).toEqual(["To do", "Done"]);
		expect(groups.map((g) => g.paletteIndex)).toEqual([0, 1]);
	});

	it("keeps dated cards as rows in card order and undated ones apart", () => {
		const [group] = buildBoardTimeline(
			[
				column({
					id: 1,
					cards: [
						card({ id: 1, dueDate: "2026-12-09" }),
						card({ id: 2 }),
						card({ id: 3, startDate: "2026-12-10", dueDate: "2026-12-12" }),
					],
				}),
			],
			windowStart,
			14,
		);
		expect(group.rows.map((r) => r.card.id)).toEqual([1, 3]);
		expect(group.unscheduled.map((c) => c.id)).toEqual([2]);
		expect(group.rows[1].bar).toEqual({
			startCol: 3,
			span: 3,
			clippedStart: false,
			clippedEnd: false,
		});
	});

	it("keeps a row without a bar when the card is outside the window", () => {
		const [group] = buildBoardTimeline(
			[column({ id: 1, cards: [card({ id: 1, dueDate: "2027-02-01" })] })],
			windowStart,
			14,
		);
		expect(group.rows).toHaveLength(1);
		expect(group.rows[0].bar).toBeNull();
	});

	it("keeps an empty column as a group", () => {
		const groups = buildBoardTimeline(
			[column({ id: 1, cards: [card({ id: 1 })] })],
			windowStart,
			14,
		);
		expect(groups).toHaveLength(1);
		expect(groups[0].rows).toEqual([]);
	});
});
