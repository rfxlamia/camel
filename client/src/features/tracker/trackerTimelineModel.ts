import {
	addDays,
	type BarPlacement,
	type DateSpan,
	dayDiff,
	MILESTONE_LABEL_DAYS,
	placeBar,
} from "../../shared/gantt/ganttDates";
import { type RollupResult, rollup } from "../../shared/trackerRollup";
import type { TrackerPhase, TrackerProject, WorkItem } from "./trackerTypes";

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

export interface PhaseMarkerPlacement {
	phase: TrackerPhase;
	/** 0-based day column inside the window. */
	col: number;
}

/** A one-day phase: its start and end are the same date. */
export function isOneDayPhase(phase: TrackerPhase): boolean {
	return phase.startDate !== null && phase.startDate === phase.endDate;
}

/** One-day phases inside the window with their day column, in date order. */
export function placePhaseMarkers(
	phases: TrackerPhase[],
	windowStart: string,
	days: number,
): PhaseMarkerPlacement[] {
	return phases
		.filter(isOneDayPhase)
		.flatMap((phase) => {
			const col = dayDiff(windowStart, phase.startDate as string);
			return col < 0 || col >= days ? [] : [{ phase, col }];
		})
		.sort(
			(a, b) =>
				a.col - b.col ||
				a.phase.position - b.phase.position ||
				a.phase.id - b.phase.id,
		);
}

/** Reserve a span beside each marker, stacking labels whose spans intersect. */
export function layoutMarkerLabels(
	placed: PhaseMarkerPlacement[],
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
