import { applyItemPatch, type ItemPatchContext } from "./trackerItemPatch";
import { addDays, type DateSpan } from "./trackerTimelineModel";
import type { WorkItem } from "./trackerTypes";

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

export type RescheduleChange = {
	startDate?: string;
	endDate?: string;
	dueDate?: string;
};

/**
 * The date fields a drag changes on the item itself. A board card ends on its
 * due date, a tracker item on its end date. Moving keeps a missing date
 * missing; stretching a one-day bar adds the edge that was dragged. Returns
 * null when nothing would change.
 */
export function rescheduleChange(
	item: WorkItem,
	mode: DragMode,
	days: number,
): RescheduleChange | null {
	const endField = item.source === "board" ? "dueDate" : "endDate";
	const start = item.startDate ?? null;
	const end = item[endField] ?? null;
	if (days === 0 || (start === null && end === null)) return null;

	const next = shiftSpan(
		{ start: start ?? end!, end: end ?? start! },
		mode,
		days,
	);
	const change: RescheduleChange = {};
	const startMoves = mode !== "end" && (start !== null || mode === "start");
	const endMoves = mode !== "start" && (end !== null || mode === "end");
	if (startMoves && next.start !== start) change.startDate = next.start;
	if (endMoves && next.end !== end) change[endField] = next.end;
	return Object.keys(change).length > 0 ? change : null;
}

/** Optimistically saves a drag through the work-item mutation layer. */
export function rescheduleItem(
	ctx: ItemPatchContext,
	item: WorkItem,
	mode: DragMode,
	days: number,
): Promise<void> {
	return applyItemPatch(
		ctx,
		item.key,
		(current) => {
			const change = rescheduleChange(current, mode, days);
			if (!change) return null;
			const fields = Object.keys(change) as (keyof RescheduleChange)[];
			return {
				request: { ...change, version: current.version },
				optimistic: { ...current, ...change },
				rollback: (latest) => {
					const restored = { ...latest };
					for (const field of fields) restored[field] = current[field] ?? null;
					return restored;
				},
			};
		},
		"Couldn't change the dates. Check your connection and try again.",
	);
}
