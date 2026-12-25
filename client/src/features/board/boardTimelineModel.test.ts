// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { WorkItem } from "../tracker";
import {
	buildBoardTimeline,
	cardDates,
	cardPercent,
	cardRescheduleChange,
	unplacedTimelineTask,
	unscheduledCards,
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
		statusRole: "backlog" as const,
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
	});

	it("keeps dated cards as rows in card order", () => {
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

describe("unscheduledCards", () => {
	it("lists cards with neither date, by column order then card order", () => {
		const cards = unscheduledCards([
			column({
				id: 2,
				position: 2048,
				cards: [card({ id: 5, doneAt: "2026-12-10T00:00:00Z" })],
			}),
			column({
				id: 1,
				position: 1024,
				cards: [
					card({ id: 1 }),
					card({ id: 2, startDate: "2026-12-10" }),
					card({ id: 3, dueDate: "2026-12-11" }),
					card({ id: 4 }),
				],
			}),
		]);
		expect(cards.map((c) => c.id)).toEqual([1, 4, 5]);
	});
});

describe("unplacedTimelineTask (#490)", () => {
	const item = {
		id: 9,
		key: "CAM-9",
		source: "tracker",
		title: "Old idea",
		assignees: [],
	} as unknown as WorkItem;

	it("reads the due date from its end date and done from its completion", () => {
		const task = unplacedTimelineTask({
			...item,
			startDate: "2026-12-08",
			endDate: "2026-12-10",
			completedAt: "2026-12-10T08:00:00Z",
		});
		expect(cardDates(task)).toEqual({ start: "2026-12-08", end: "2026-12-10" });
		expect(cardPercent(task)).toBe(100);
	});

	it("is undated and open when the item says nothing", () => {
		const task = unplacedTimelineTask(item);
		expect(cardDates(task)).toBeNull();
		expect(cardPercent(task)).toBe(0);
	});
});

describe("cardRescheduleChange", () => {
	it("moves the start and due dates together", () => {
		expect(
			cardRescheduleChange(
				card({ id: 1, startDate: "2026-12-08", dueDate: "2026-12-10" }),
				"move",
				2,
			),
		).toStrictEqual({ startDate: "2026-12-10", dueDate: "2026-12-12" });
	});

	it("adds a start date when a due-only card is stretched back", () => {
		expect(
			cardRescheduleChange(card({ id: 1, dueDate: "2026-12-10" }), "start", -2),
		).toStrictEqual({ startDate: "2026-12-08" });
	});

	it("keeps the old day as the start when a due-only card is stretched forward", () => {
		expect(
			cardRescheduleChange(card({ id: 1, dueDate: "2026-12-10" }), "end", 3),
		).toStrictEqual({ startDate: "2026-12-10", dueDate: "2026-12-13" });
	});

	it("adds a due date when a start-only card is stretched forward", () => {
		expect(
			cardRescheduleChange(card({ id: 1, startDate: "2026-12-10" }), "end", 1),
		).toStrictEqual({ dueDate: "2026-12-11" });
	});

	it("is null without dates", () => {
		expect(cardRescheduleChange(card({ id: 1 }), "move", 1)).toBeNull();
	});
});
