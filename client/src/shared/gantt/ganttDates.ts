// Day math shared by the Gantt primitives and their callers.
// Dates are `YYYY-MM-DD` strings. Day math runs on UTC midnights so no time
// zone or daylight-saving change can move a bar by a day.
const DAY_MS = 86_400_000;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function toUtc(date: string): number {
	const [y, m, d] = date.split("-").map(Number);
	return Date.UTC(y, m - 1, d);
}

function fromUtc(ms: number): string {
	return new Date(ms).toISOString().slice(0, 10);
}

export function monthStart(date: string, offset = 0): string {
	const [year, month] = date.split("-").map(Number);
	return fromUtc(Date.UTC(year, month - 1 + offset, 1));
}

export function addDays(date: string, n: number): string {
	return fromUtc(toUtc(date) + n * DAY_MS);
}

/** Whole days from `a` to `b` (positive when `b` is later). */
export function dayDiff(a: string, b: string): number {
	return Math.round((toUtc(b) - toUtc(a)) / DAY_MS);
}

export function mondayOf(date: string): string {
	const weekday = new Date(toUtc(date)).getUTCDay();
	return addDays(date, -((weekday + 6) % 7));
}

export function weekdayLabel(date: string): string {
	return WEEKDAYS[new Date(toUtc(date)).getUTCDay()];
}

export function isWeekend(date: string): boolean {
	const weekday = new Date(toUtc(date)).getUTCDay();
	return weekday === 0 || weekday === 6;
}

export interface WeekSpan {
	start: string;
	end: string;
	/** 0-based day column inside the window. */
	startCol: number;
	span: number;
}

/** Monday-start weeks across the window, cut at its edges. */
export function weekSpans(windowStart: string, days: number): WeekSpan[] {
	const weeks: WeekSpan[] = [];
	let col = 0;
	while (col < days) {
		const start = addDays(windowStart, col);
		const nextMonday = addDays(mondayOf(start), 7);
		const span = Math.min(dayDiff(start, nextMonday), days - col);
		weeks.push({ start, end: addDays(start, span - 1), startCol: col, span });
		col += span;
	}
	return weeks;
}

export interface DateSpan {
	start: string;
	end: string;
}

export interface BarPlacement {
	/** 0-based day column inside the window. */
	startCol: number;
	/** Days covered, end inclusive. */
	span: number;
	clippedStart: boolean;
	clippedEnd: boolean;
}

/** Where a span sits in the window, cut at its edges; null when outside. */
export function placeBar(
	span: DateSpan,
	windowStart: string,
	days: number,
): BarPlacement | null {
	const from = dayDiff(windowStart, span.start);
	const to = dayDiff(windowStart, span.end);
	if (to < 0 || from > days - 1) return null;
	const startCol = Math.max(from, 0);
	const endCol = Math.min(to, days - 1);
	return {
		startCol,
		span: endCol - startCol + 1,
		clippedStart: from < 0,
		clippedEnd: to > days - 1,
	};
}

export const MILESTONE_LABEL_DAYS = 3;

/** What a drag changes: the whole bar, or one of its edges. */
export type DragMode = "move" | "start" | "end";

/** Whole day columns covered by a horizontal drag of `dx` pixels. */
export function dragDays(dx: number, columnWidth: number): number {
	return Math.round(dx / columnWidth) || 0;
}

/** A span after a drag; an edge never crosses the other one. */
export function shiftSpan(span: DateSpan, mode: DragMode, days: number) {
	if (mode === "move") {
		return { start: addDays(span.start, days), end: addDays(span.end, days) };
	}
	if (mode === "start") {
		const start = addDays(span.start, days);
		return { start: start > span.end ? span.end : start, end: span.end };
	}
	const end = addDays(span.end, days);
	return { start: span.start, end: end < span.start ? span.start : end };
}

/**
 * The dates a drag changes. Moving keeps a missing date missing. Stretching
 * saves both edges of the new span, so a one-day bar with a missing date
 * keeps its old day as the fixed edge instead of jumping to the dragged one.
 * Returns null when nothing would change.
 */
export function rescheduleDates(
	start: string | null,
	end: string | null,
	mode: DragMode,
	days: number,
): { start?: string; end?: string } | null {
	if (days === 0 || (start === null && end === null)) return null;

	const span = { start: start ?? end!, end: end ?? start! };
	const next = shiftSpan(span, mode, days);
	if (next.start === span.start && next.end === span.end) return null;
	const change: { start?: string; end?: string } = {};
	// A move keeps a missing date missing; a stretch fills it with the fixed edge.
	const resize = mode !== "move";
	if ((resize || start !== null) && next.start !== start) {
		change.start = next.start;
	}
	if ((resize || end !== null) && next.end !== end) change.end = next.end;
	return change;
}
