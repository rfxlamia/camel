import type { MyWorkItem } from "../../shared/myWorkTypes";
import { validDateOnly } from "../../shared/workspaceDates";
import { isMyWorkItemDueToday, isMyWorkItemOverdue } from "./myWorkOrdering";

export type MyWorkDueTone = "overdue" | "today" | "neutral";

/** The raw due value a row shows: board due date or tracker end date. */
export function dueValueOf(item: MyWorkItem): string | null {
	return item.columnId != null
		? (item.dueDate ?? null)
		: (item.endDate ?? null);
}

export function formatDueDate(value: string | null): string | null {
	if (!value) return null;
	const parsedDate = validDateOnly(value);
	const parsed = parsedDate
		? new Date(`${parsedDate}T00:00:00Z`)
		: new Date(value);
	if (Number.isNaN(parsed.getTime())) return null;
	return new Intl.DateTimeFormat("en-US", {
		month: "short",
		day: "numeric",
		timeZone: "UTC",
	}).format(parsed);
}

/**
 * Chip tone for an item's due date, or null when it has none. Finished items
 * stay neutral: a Done task due yesterday is not "Overdue".
 */
export function dueTone(
	item: MyWorkItem,
	now = new Date(),
): MyWorkDueTone | null {
	if (!formatDueDate(dueValueOf(item))) return null;
	if (isMyWorkItemOverdue(item, now)) return "overdue";
	if (isMyWorkItemDueToday(item, now)) return "today";
	return "neutral";
}
