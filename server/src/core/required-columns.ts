// #472 (R4): every workflow keeps a Backlog and a Done column.
import type { ColumnStatusRole } from "./column-status-map.js";

export const NEEDS_BACKLOG_MESSAGE =
	"A workflow needs at least one Backlog column";
export const NEEDS_DONE_MESSAGE = "A workflow needs at least one Done column";

export type RequiredColumnInput = {
	id: number;
	is_done: boolean;
	status_role: ColumnStatusRole;
};

const isBacklog = (column: RequiredColumnInput) =>
	!column.is_done && column.status_role === "backlog";
const isDone = (column: RequiredColumnInput) => column.is_done;

/**
 * The refusal when a change to `changedId` removes a requirement, else null.
 * A workflow that already lacks one can still be changed and repaired.
 */
export function removedRequirement(
	before: readonly RequiredColumnInput[],
	after: readonly RequiredColumnInput[],
	changedId: number,
): string | null {
	const backlogs = before.filter(isBacklog);
	// The only Backlog stays one, even when another column turns into a Backlog
	// by losing Done in the same change.
	const onlyBacklogLost =
		backlogs.length === 1 &&
		backlogs[0].id === changedId &&
		!after.some((column) => column.id === changedId && isBacklog(column));
	if (backlogs.length > 0 && (onlyBacklogLost || !after.some(isBacklog))) {
		return NEEDS_BACKLOG_MESSAGE;
	}
	if (before.some(isDone) && !after.some(isDone)) return NEEDS_DONE_MESSAGE;
	return null;
}
