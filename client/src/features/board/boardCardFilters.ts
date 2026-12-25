import {
	localDateInTimezone,
	sundayOnOrAfter,
} from "../../shared/workspaceDates";
import type { Card, Column } from "../../types";

/** The Board's card filters (#283). Active dimensions combine with AND. */
export interface BoardCardFilters {
	labelId: number | null;
	assigneeId: number | null;
	projectId: number | null;
	/** A running or planned sprint (#409). */
	sprintId: number | null;
	dueThisWeek: boolean;
}

export const EMPTY_BOARD_FILTERS: BoardCardFilters = {
	labelId: null,
	assigneeId: null,
	projectId: null,
	sprintId: null,
	dueThisWeek: false,
};

/** Workspace-local today through the Sunday on or after it, inclusive. */
export interface DueWeekWindow {
	today: string;
	weekEnd: string;
}

export function hasActiveBoardFilters(filters: BoardCardFilters): boolean {
	return (
		filters.labelId !== null ||
		filters.assigneeId !== null ||
		filters.projectId !== null ||
		filters.sprintId !== null ||
		filters.dueThisWeek
	);
}

export function dueThisWeekWindow(
	now: Date,
	timezone: string | null | undefined,
): DueWeekWindow | null {
	const today = localDateInTimezone(now, timezone);
	return today ? { today, weekEnd: sundayOnOrAfter(today) } : null;
}

export function cardMatchesBoardFilters(
	card: {
		labels?: readonly { id: number }[];
		assignees: readonly { id: number }[];
		projectId?: number | null;
		sprintId?: number | null;
		dueDate?: string | null;
		/** The due date of a task without a column, which has no `dueDate`. */
		endDate?: string | null;
	},
	filters: BoardCardFilters,
	week: DueWeekWindow | null,
): boolean {
	const { labelId, assigneeId, projectId, sprintId, dueThisWeek } = filters;
	if (labelId !== null && !card.labels?.some((label) => label.id === labelId))
		return false;
	if (
		assigneeId !== null &&
		!card.assignees.some((assignee) => assignee.id === assigneeId)
	)
		return false;
	if (projectId !== null && card.projectId !== projectId) return false;
	if (sprintId !== null && card.sprintId !== sprintId) return false;
	if (dueThisWeek) {
		const due = card.dueDate ?? card.endDate;
		if (!week || !due || due < week.today || due > week.weekEnd) return false;
	}
	return true;
}

/**
 * Columns with only the cards a filter keeps. Every column stays, so pickers
 * that list columns are unaffected; with no filter the same array returns.
 */
export function filterColumnCards(
	columns: Column[],
	cardFilter: ((card: Card) => boolean) | undefined,
): Column[] {
	if (!cardFilter) return columns;
	return columns.map((column) => ({
		...column,
		cards: column.cards.filter(cardFilter),
	}));
}
