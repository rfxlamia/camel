import { isCardDone } from "../../shared/boardViewUtils";
import {
	type BarPlacement,
	type DateSpan,
	type DragMode,
	placeBar,
	rescheduleDates,
} from "../../shared/gantt/ganttDates";
import type { Card, Column } from "./boardTypes";

/**
 * A card's span on the timeline: start date to due date. With one date set
 * the span is that single day; reversed dates are swapped.
 */
export function cardDates(card: Card): DateSpan | null {
	const start = card.startDate ?? card.dueDate ?? null;
	const end = card.dueDate ?? card.startDate ?? null;
	if (start === null || end === null) return null;
	return start <= end ? { start, end } : { start: end, end: start };
}

/** 100 when done, else the checklist ratio when there is one, else 0. */
export function cardPercent(card: Card): number {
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
	card: Card;
	dates: DateSpan;
	percent: number;
	/** Null when the card lies outside the window. */
	bar: BarPlacement | null;
}

export interface BoardTimelineGroup {
	column: Column;
	/** Position of the column on the board; picks its category pastel. */
	paletteIndex: number;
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

/** One group per column, in board order; empty columns stay as groups. */
export function buildBoardTimeline(
	columns: Column[],
	windowStart: string,
	days: number,
): BoardTimelineGroup[] {
	return sortedColumns(columns).map((column, paletteIndex) => ({
		column,
		paletteIndex,
		rows: column.cards.flatMap((card) => {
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
		}),
	}));
}
