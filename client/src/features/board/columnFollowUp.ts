import { api } from "../../api";
import {
	checklistWarningText,
	isOpenItem,
} from "../../shared/workItemFollowUp";
import { followUpWorkItem } from "../../shared/workItemMutations";
import { toastWorkItem } from "../../shared/workItemPrompts";
import type { Card, Column } from "../../types";

export type ColumnChange = "done" | "deleted";

/** The column's open cards, with its Subtasks even while the Board hides them. */
async function openCards(workspaceId: number, column: Column): Promise<Card[]> {
	if (!column.subtaskCount) return column.cards.filter(isOpenItem);
	const { columns } = await api.getBoard(workspaceId, {
		subtasks: true,
		...(column.projectId && { projectId: column.projectId }),
	});
	return (columns.find(({ id }) => id === column.id)?.cards ?? []).filter(
		isOpenItem,
	);
}

/**
 * Call it before a column becomes the Done one or is deleted, and the returned
 * function once that is stored: it can close the last open Subtask of a Task,
 * or complete cards with unchecked checklist items (#476). It never fails.
 */
export async function watchColumnCards(
	workspaceId: number,
	column: Column | undefined,
	change: ColumnChange,
	/** Of a deleted column, the cards that move to a Done column (#472). */
	completed?: ReadonlySet<number>,
): Promise<() => void> {
	const cards = column
		? await openCards(workspaceId, column).catch(() => [])
		: [];
	return () => {
		const done =
			change === "done" ? cards : cards.filter(({ id }) => completed?.has(id));
		if (done.length) {
			const warning = checklistWarningText(done);
			if (warning) toastWorkItem(warning, "warning");
		}
		for (const card of cards)
			if (card.parent) followUpWorkItem(workspaceId, card, null);
	};
}
