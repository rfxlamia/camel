// #472 (R4): what the last Backlog and Done column of the workspace refuse.
// The server enforces the same rule in core/required-columns.ts.
import type { Column } from "../../types";
import type { ColumnStatusSlot } from "./ColumnStatusRoleField";

export const NEEDS_BACKLOG_MESSAGE =
	"A workflow needs at least one Backlog column";
export const NEEDS_DONE_MESSAGE = "A workflow needs at least one Done column";

export type ColumnLock = {
	/** Why the column cannot be deleted. */
	delete: string;
	/** Why a status cannot be chosen; the current one is never listed. */
	slots: Partial<Record<ColumnStatusSlot, string>>;
};

// Constants, so that a memoized column does not re-render on every refresh.
const ONLY_BACKLOG: ColumnLock = {
	delete: NEEDS_BACKLOG_MESSAGE,
	slots: {
		todo: NEEDS_BACKLOG_MESSAGE,
		in_progress: NEEDS_BACKLOG_MESSAGE,
		done: NEEDS_BACKLOG_MESSAGE,
	},
};
const ONLY_DONE: ColumnLock = {
	delete: NEEDS_DONE_MESSAGE,
	slots: {
		backlog: NEEDS_DONE_MESSAGE,
		todo: NEEDS_DONE_MESSAGE,
		in_progress: NEEDS_DONE_MESSAGE,
	},
};

export const LAST_PROJECT_COLUMN_MESSAGE =
	"A project's workflow needs at least one column";

const isBacklog = (column: Column) =>
	!column.isDone && column.statusRole === "backlog";

/** The locked columns by id; a column without one refuses nothing. */
export function columnLocks(
	columns: readonly Column[],
): Map<number, ColumnLock> {
	const locks = new Map<number, ColumnLock>();
	const backlogs = columns.filter(isBacklog);
	const done = columns.filter((column) => column.isDone);
	if (backlogs.length === 1) locks.set(backlogs[0].id, ONLY_BACKLOG);
	if (done.length === 1) locks.set(done[0].id, ONLY_DONE);
	// Without it the project would silently inherit again.
	const [only] = columns;
	if (columns.length === 1 && only.projectId) {
		locks.set(only.id, {
			slots: locks.get(only.id)?.slots ?? {},
			delete: LAST_PROJECT_COLUMN_MESSAGE,
		});
	}
	return locks;
}

/** The columns that can take on a requirement the workflow lacks. */
export function columnGaps(columns: readonly Column[]) {
	const backlogs = columns.filter(isBacklog);
	return {
		backlog: backlogs.length
			? null
			: columns.filter((column) => !column.isDone),
		done: columns.some((column) => column.isDone)
			? null
			: columns.filter(
					(column) => !(backlogs.length === 1 && isBacklog(column)),
				),
	};
}
