import { type RollupResult, rollup } from "../../shared/trackerRollup";
import type {
	TrackerMilestone,
	TrackerProject,
	WorkItem,
} from "./trackerTypes";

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

/**
 * The item's span. A missing start or end falls back to the other date;
 * board items carry only a due date, which becomes a one-day span.
 */
export function itemDates(item: WorkItem): DateSpan | null {
	const start = item.startDate ?? item.endDate ?? item.dueDate ?? null;
	const end = item.endDate ?? item.dueDate ?? item.startDate ?? null;
	if (start === null || end === null) return null;
	return start <= end ? { start, end } : { start: end, end: start };
}

/** 100 when done, else the checklist ratio when there is one, else 0. */
export function itemPercent(item: WorkItem): number {
	if (item.status.category === "completed") return 100;
	const total = item.checklist?.total ?? 0;
	if (total > 0) return Math.round(((item.checklist?.done ?? 0) / total) * 100);
	return 0;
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

export interface TimelineRow {
	item: WorkItem;
	assignee: string;
	percent: number;
	dates: DateSpan | null;
	bar: BarPlacement | null;
}

export interface TimelineGroup {
	key: string;
	phaseId: number | null;
	name: string;
	rollup: RollupResult;
	/** Items with dates, in list order; `bar` is null outside the window. */
	rows: TimelineRow[];
	unscheduled: TimelineRow[];
}

export const NO_PHASE_GROUP_KEY = "no-phase";

function toRow(item: WorkItem, windowStart: string, days: number): TimelineRow {
	const first = item.assignees[0];
	const dates = itemDates(item);
	return {
		item,
		assignee: first ? first.displayName || first.username : "Unassigned",
		percent: itemPercent(item),
		dates,
		bar: dates ? placeBar(dates, windowStart, days) : null,
	};
}

function group(
	phaseId: number | null,
	name: string,
	items: WorkItem[],
	windowStart: string,
	days: number,
): TimelineGroup {
	const all = items.map((item) => toRow(item, windowStart, days));
	return {
		key: phaseId === null ? NO_PHASE_GROUP_KEY : String(phaseId),
		phaseId,
		name,
		rollup: rollup(items),
		rows: all.filter((r) => r.dates !== null),
		unscheduled: all.filter((r) => r.dates === null),
	};
}

/** Phase groups in phase order, then No phase when it has items. */
export function buildTimeline(
	project: TrackerProject,
	itemsByPhase: Map<number | null, WorkItem[]>,
	windowStart: string,
	days: number,
): { days: string[]; groups: TimelineGroup[] } {
	const phases = [...project.phases].sort((a, b) => a.position - b.position);
	const groups = phases.map((phase) =>
		group(
			phase.id,
			phase.name,
			itemsByPhase.get(phase.id) ?? [],
			windowStart,
			days,
		),
	);
	const loose = itemsByPhase.get(null) ?? [];
	if (loose.length > 0) {
		groups.push(group(null, "No phase", loose, windowStart, days));
	}
	return {
		days: Array.from({ length: days }, (_, i) => addDays(windowStart, i)),
		groups,
	};
}

export interface MilestonePlacement {
	milestone: TrackerMilestone;
	/** 0-based day column inside the window. */
	col: number;
}

/** Milestones inside the window with their day column, in date order. */
export function placeMilestones(
	milestones: TrackerMilestone[],
	windowStart: string,
	days: number,
): MilestonePlacement[] {
	return milestones
		.flatMap((milestone) => {
			const start = dayDiff(windowStart, milestone.startDate);
			const end = dayDiff(windowStart, milestone.endDate);
			const from = Math.min(start, end);
			const to = Math.max(start, end);
			if (to < 0 || from >= days) return [];
			return [{ milestone, col: Math.min(Math.max(from, 0), days - 1) }];
		})
		.sort((a, b) => a.col - b.col || a.milestone.id - b.milestone.id);
}

export const MILESTONE_LABEL_DAYS = 3;

/** Reserve a span beside each marker, stacking labels whose spans intersect. */
export function layoutMilestoneLabels(
	placed: MilestonePlacement[],
	days: number,
) {
	const rows: Array<Array<{ start: number; end: number }>> = [];
	const markers = placed.map((placement) => {
		const { col } = placement;
		const labelBefore = col + MILESTONE_LABEL_DAYS >= days;
		const interval = labelBefore
			? { start: col - MILESTONE_LABEL_DAYS, end: col }
			: { start: col, end: col + MILESTONE_LABEL_DAYS };
		const freeRow = rows.findIndex((row) =>
			row.every(
				({ start, end }) => interval.end < start || interval.start > end,
			),
		);
		const row = freeRow === -1 ? rows.length : freeRow;
		(rows[row] ??= []).push(interval);
		return { ...placement, row, labelBefore };
	});
	return { markers, rowCount: rows.length };
}
