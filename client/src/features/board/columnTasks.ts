import type { Card, Column } from "../../types";

/**
 * A column's Tasks, without the Subtask cards a member can show (#476).
 * Everything that counts, limits or plans work reads these: a Subtask is part
 * of its Task, never one more.
 */
export function columnTasks(column: Pick<Column, "cards">): Card[] {
	return column.cards.some((card) => card.parent)
		? column.cards.filter((card) => !card.parent)
		: column.cards;
}

export function hasSubtaskCards(columns: readonly Column[]): boolean {
	return columns.some((column) => column.cards.some((card) => card.parent));
}

/** The same columns with only their Tasks, for views that show no Subtasks. */
export function columnsOfTasks(columns: Column[]): Column[] {
	return hasSubtaskCards(columns)
		? columns.map((column) => ({ ...column, cards: columnTasks(column) }))
		: columns;
}
