import { isCardDone } from "../../shared/boardViewUtils";
import {
	type BarPlacement,
	type DateSpan,
	type DragMode,
	placeBar,
	rescheduleDates,
} from "../../shared/gantt/ganttDates";
import type { WorkItem } from "../tracker";
import type { Card, Column } from "./boardTypes";

/** What the timeline shows of a task: a card, or a task without a column. */
export type TimelineTask = Pick<
	Card,
	| "id"
	| "key"
	| "title"
	| "startDate"
	| "dueDate"
	| "doneAt"
	| "checklist"
	| "assignees"
	| "parent"
> &
	Partial<Pick<Card, "columnId">>;

/**
 * A task without a column (#490), which keeps its due date in `endDate` and
 * its completion in `completedAt`.
 */
export function unplacedTimelineTask(item: WorkItem): TimelineTask {
	const { id, key, title, startDate, checklist, assignees } = item;
	return {
		id,
		key,
		title,
		startDate,
		dueDate: item.endDate ?? null,
		doneAt: item.completedAt ?? null,
		checklist,
		assignees,
	};
}

/**
 * A card's span on the timeline: start date to due date. With one date set
 * the span is that single day; reversed dates are swapped.
 */
export function cardDates(
	card: Pick<Card, "startDate" | "dueDate">,
): DateSpan | null {
	const start = card.startDate ?? card.dueDate ?? null;
	const end = card.dueDate ?? card.startDate ?? null;
	if (start === null || end === null) return null;
	return start <= end ? { start, end } : { start: end, end: start };
}

/** 100 when done, else the checklist ratio when there is one, else 0. */
export function cardPercent(card: Pick<Card, "doneAt" | "checklist">): number {
	if (isCardDone(card)) return 100;
	const total = card.checklist?.total ?? 0;
	if (total > 0) return Math.round(((card.checklist?.done ?? 0) / total) * 100);
	return 0;
}

/** The card dates a timeline drag changes, or null when nothing changes. */
export function cardRescheduleChange(
	card: Card,
	mode: DragMode,
	days: number,
): { startDate?: string; dueDate?: string } | null {
	const dates = rescheduleDates(
		card.startDate ?? null,
		card.dueDate,
		mode,
		days,
	);
	if (!dates) return null;
	const change: { startDate?: string; dueDate?: string } = {};
	if (dates.start !== undefined) change.startDate = dates.start;
	if (dates.end !== undefined) change.dueDate = dates.end;
	return change;
}

export interface BoardTimelineRow {
	card: TimelineTask;
	dates: DateSpan;
	percent: number;
	/** Null when the card lies outside the window. */
	bar: BarPlacement | null;
}

export interface BoardTimelineGroup {
	column: Column;
	/** Dated cards, in the column's card order. */
	rows: BoardTimelineRow[];
}

function sortedColumns(columns: Column[]): Column[] {
	return [...columns].sort((a, b) => a.position - b.position);
}

/**
 * Cards with neither a start nor a due date, by board order. Done cards are
 * included: unlike the old calendar tray, every undated card is listed.
 */
export function unscheduledCards(columns: Column[]): Card[] {
	return sortedColumns(columns).flatMap((column) =>
		column.cards.filter((card) => cardDates(card) === null),
	);
}

/** A row for each dated task, in the order given. */
export function timelineRows(
	cards: readonly TimelineTask[],
	windowStart: string,
	days: number,
): BoardTimelineRow[] {
	return cards.flatMap((card) => {
		const dates = cardDates(card);
		if (!dates) return [];
		return [
			{
				card,
				dates,
				percent: cardPercent(card),
				bar: placeBar(dates, windowStart, days),
			},
		];
	});
}

/** One group per column, in board order; empty columns stay as groups. */
export function buildBoardTimeline(
	columns: Column[],
	windowStart: string,
	days: number,
): BoardTimelineGroup[] {
	return sortedColumns(columns).map((column) => ({
		column,
		rows: timelineRows(column.cards, windowStart, days),
	}));
}
