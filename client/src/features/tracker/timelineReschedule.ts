import { type DragMode, rescheduleDates } from "../../shared/gantt/ganttDates";
import { applyItemPatch, type ItemPatchContext } from "./trackerItemPatch";
import type { WorkItem } from "./trackerTypes";

export type RescheduleChange = {
	startDate?: string;
	endDate?: string;
	dueDate?: string;
};

/**
 * The date fields a drag changes on the item itself. A board card ends on its
 * due date, a tracker item on its end date (see `rescheduleDates`).
 */
export function rescheduleChange(
	item: WorkItem,
	mode: DragMode,
	days: number,
): RescheduleChange | null {
	const endField = item.source === "board" ? "dueDate" : "endDate";
	const dates = rescheduleDates(
		item.startDate ?? null,
		item[endField] ?? null,
		mode,
		days,
	);
	if (!dates) return null;
	const change: RescheduleChange = {};
	if (dates.start !== undefined) change.startDate = dates.start;
	if (dates.end !== undefined) change[endField] = dates.end;
	return change;
}

type DateChange = Partial<Record<keyof RescheduleChange, string | null>>;

export function saveSchedule(
	ctx: ItemPatchContext,
	item: WorkItem,
	build: (current: WorkItem) => DateChange | null,
	onSaved?: (before: WorkItem, after: WorkItem) => void,
) {
	return applyItemPatch(
		ctx,
		item.key,
		(current) => {
			if (
				(current.source === "board") !== (item.source === "board") ||
				current.projectId !== item.projectId
			)
				return null;
			const change = build(current);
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
		onSaved,
	);
}
