import { sql } from "kysely";

/**
 * Checklist counts for a `cards as c` select (#237). Correlated subqueries keep
 * the board and work-item reads one row per card.
 */
export const checklistDoneCount =
	sql<number>`(SELECT count(*)::int FROM card_checklist_items ci WHERE ci.card_id = c.id AND ci.done)`.as(
		"checklist_done",
	);

export const checklistTotalCount =
	sql<number>`(SELECT count(*)::int FROM card_checklist_items ci WHERE ci.card_id = c.id)`.as(
		"checklist_total",
	);

export type ChecklistCountsRow = {
	checklist_done?: number | null;
	checklist_total?: number | null;
};

export function checklistCounts(row: ChecklistCountsRow) {
	return { done: row.checklist_done ?? 0, total: row.checklist_total ?? 0 };
}
