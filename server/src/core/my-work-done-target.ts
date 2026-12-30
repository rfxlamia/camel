import {
	type ColumnStatusInput,
	mapColumnSlots,
	type StatusSlot,
	statusIdForSlot,
} from "./column-status-map.js";
import { resolveColumnForStatusChange } from "./column-status-reverse.js";

export type MyWorkDoneBoardColumn = ColumnStatusInput & {
	workspaceId: number;
	boardId: number | null;
	/** Set on a column of a project's own workflow (#472). */
	projectId: number | null;
};

export type MyWorkDoneStatusVocabulary = {
	id: number;
	workspaceId: number;
	kind: string;
	slot: StatusSlot | null;
	/** Existing vocabulary ordering; id is the stable tie-breaker. */
	position?: number;
};

export type MyWorkDoneTargetInputs = {
	boardColumns: readonly MyWorkDoneBoardColumn[];
	statusVocabularies: readonly MyWorkDoneStatusVocabulary[];
};

export type MyWorkDoneTargetCandidate = {
	workspaceId: number;
	columnId: number | null;
};
export type MyWorkDoneTarget =
	| { available: true; columnId: number | null; statusId: number; slot: "done" }
	| { available: false; reason: "missing_done_mapping" };

const unavailable = (): MyWorkDoneTarget => ({
	available: false,
	reason: "missing_done_mapping",
});

function compareStatusVocabulary(
	left: MyWorkDoneStatusVocabulary,
	right: MyWorkDoneStatusVocabulary,
): number {
	const leftPosition = left.position ?? Number.POSITIVE_INFINITY;
	const rightPosition = right.position ?? Number.POSITIVE_INFINITY;
	if (leftPosition !== rightPosition) return leftPosition - rightPosition;
	return left.id - right.id;
}

function statusIdForWorkspaceSlot(
	statusVocabularies: readonly MyWorkDoneStatusVocabulary[],
	workspaceId: number,
	slot: StatusSlot,
): number | null {
	const rows = statusVocabularies
		.filter((row) => row.workspaceId === workspaceId)
		.sort(compareStatusVocabulary);
	return statusIdForSlot(rows, slot);
}

export function resolveMyWorkDoneTarget(
	candidate: MyWorkDoneTargetCandidate,
	inputs: MyWorkDoneTargetInputs,
): MyWorkDoneTarget {
	const statusId = statusIdForWorkspaceSlot(
		inputs.statusVocabularies,
		candidate.workspaceId,
		"done",
	);
	if (statusId === null) return unavailable();
	if (candidate.columnId === null)
		return { available: true, columnId: null, statusId, slot: "done" };
	const currentColumn = inputs.boardColumns.find(
		(column) =>
			column.workspaceId === candidate.workspaceId &&
			column.id === candidate.columnId,
	);
	if (!currentColumn) return unavailable();

	const siblingColumns = inputs.boardColumns.filter(
		(column) =>
			column.workspaceId === currentColumn.workspaceId &&
			column.boardId === currentColumn.boardId &&
			column.projectId === currentColumn.projectId,
	);
	const destinationColumnId = resolveColumnForStatusChange(
		currentColumn.id,
		"done",
		siblingColumns,
	);
	if (destinationColumnId === "unmappable" || destinationColumnId === null) {
		return unavailable();
	}

	const destinationSlot =
		mapColumnSlots(siblingColumns).get(destinationColumnId);
	if (destinationSlot !== "done") return unavailable();
	return {
		available: true,
		columnId: destinationColumnId,
		statusId,
		slot: "done",
	};
}

export const resolveDoneTarget = resolveMyWorkDoneTarget;
