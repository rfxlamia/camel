import type { Column } from "../../types";

// Match the server's messages in server/src/lib/task-create-backlog.ts.
export const NO_BACKLOG_MESSAGE = "No Backlog column is configured";
export const BACKLOG_CHANGED_MESSAGE = "The Backlog column changed. Try again.";

export function taskBacklog(columns: readonly Column[]): Column | null {
	return (
		columns
			.filter((c) => !c.isDone && c.statusRole === "backlog")
			.sort((a, b) => a.position - b.position || a.id - b.id)[0] ?? null
	);
}

export function backlogError(column: Column | null) {
	if (!column) return NO_BACKLOG_MESSAGE;
	return column.wipLimit !== null && column.cards.length >= column.wipLimit
		? "Backlog has reached its WIP limit"
		: null;
}
