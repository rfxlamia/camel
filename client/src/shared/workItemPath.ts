import { taskPath } from "./taskLink";

/** Where a work item opens over the Board: its card panel or the task drawer. */
export function workItemSourcePath(item: {
	id: number;
	key: string;
	columnId?: number | null;
	/** A Subtask has no card panel; it opens in the drawer (#476). */
	parent?: { key: string } | null;
}): string {
	return item.columnId != null && !item.parent
		? `/board/card/${item.id}`
		: taskPath(item.key);
}
