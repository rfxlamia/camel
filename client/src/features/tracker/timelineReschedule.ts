import { type DragMode, shiftSpan } from "../../shared/gantt/ganttDates";
import { applyItemPatch, type ItemPatchContext } from "./trackerItemPatch";
import type { WorkItem } from "./trackerTypes";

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
