import type { Column } from "../../types";

export function taskBacklog(columns: readonly Column[]): Column | null {
	return (
		columns
			.filter((c) => !c.isDone && c.statusRole === "backlog")
			.sort((a, b) => a.position - b.position || a.id - b.id)[0] ?? null
	);
}

export function backlogError(column: Column | null) {
	if (!column) return "No Backlog column is configured";
	return column.wipLimit !== null && column.cards.length >= column.wipLimit
		? "Backlog has reached its WIP limit"
		: null;
}
