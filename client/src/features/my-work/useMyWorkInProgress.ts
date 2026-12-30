import { useCallback, useRef, useState } from "react";
import { api } from "../../api";
import type { MyWorkItem } from "../../shared/myWorkTypes";
import { sortStatusesByPosition } from "../../shared/trackerUtils";
import {
	myWorkMutationIdentity,
	updateWorkItemStatus,
} from "../../shared/workItemMutations";
import type { TrackerVocabulary } from "../../types";
import {
	errorMessage,
	isVersionConflict,
	type MyWorkDoneFeedback,
} from "./myWorkDoneFeedback";

type StatusLoad =
	| { status: "idle" | "loading" | "error" }
	| { status: "ready"; statuses: TrackerVocabulary[] };

export interface MyWorkInProgressController {
	/** Fetch the workspace's statuses; called when the picker opens. */
	load: () => void;
	/** Loaded statuses, for Tracker's progress glyph. */
	statuses: TrackerVocabulary[] | null;
	/** The status In Progress moves to, or null while unknown/unavailable. */
	statusId: number | null;
	inFlight: boolean;
	message: MyWorkDoneFeedback | null;
	clearMessage: () => void;
	choose: () => Promise<void>;
}

/**
 * A board card's status change maps through the status slot to a column, so
 * only the `in_progress` slot works there. Tracker items fall back to the
 * first started status when the vocabulary has no slots.
 */
export function inProgressStatusId(
	statuses: TrackerVocabulary[],
	columnId: MyWorkItem["columnId"],
): number | null {
	const slotted = statuses.find((s) => s.slot === "in_progress");
	if (slotted) return slotted.id;
	if (columnId != null) return null;
	return (
		sortStatusesByPosition(statuses).find((s) => s.category === "started")
			?.id ?? null
	);
}

function failureFeedback(error: unknown): MyWorkDoneFeedback {
	if (isVersionConflict(error)) {
		return {
			kind: "warning",
			message: "Someone else updated this item first — refreshed.",
		};
	}
	return {
		kind: "error",
		message:
			errorMessage(error) ??
			"Couldn't move this work to In Progress. Check your connection and try again.",
	};
}

/**
 * Failed In Progress moves by item identity, so the explanation survives the
 * refresh rebuilding the row. Like Done's failure snapshot, an entry stays
 * until the next status choice on that item.
 */
const inProgressFailures = new Map<string, MyWorkDoneFeedback>();

/** Test-only reset for the process-local In Progress failures. */
export function resetMyWorkInProgressFailuresForTests(): void {
	inProgressFailures.clear();
}

/** The row's In Progress choice: the shared status mutation, then a refresh. */
export function useMyWorkInProgress({
	item,
	onRefresh,
}: {
	item: MyWorkItem;
	onRefresh?: () => void | Promise<void>;
}): MyWorkInProgressController {
	const [load, setLoad] = useState<StatusLoad>({ status: "idle" });
	const [inFlight, setInFlight] = useState(false);
	const identity = myWorkMutationIdentity(item);
	const [message, setMessage] = useState<MyWorkDoneFeedback | null>(
		() => inProgressFailures.get(identity) ?? null,
	);
	const loading = useRef(false);
	const { workspaceId } = item;
	const clearMessage = () => {
		inProgressFailures.delete(identity);
		setMessage(null);
	};

	const startLoad = useCallback(() => {
		if (loading.current) return;
		loading.current = true;
		setLoad({ status: "loading" });
		api.listTrackerVocabularies(workspaceId, "status").then(
			(statuses) => setLoad({ status: "ready", statuses }),
			() => {
				loading.current = false;
				setLoad({ status: "error" });
			},
		);
	}, [workspaceId]);

	const statuses = load.status === "ready" ? load.statuses : null;
	const statusId = statuses
		? inProgressStatusId(statuses, item.columnId)
		: null;

	const choose = async () => {
		if (statusId === null || inFlight) return;
		setInFlight(true);
		clearMessage();
		try {
			await updateWorkItemStatus(workspaceId, item, statusId, item.version);
		} catch (error) {
			const feedback = failureFeedback(error);
			// Saved before the refresh, which may unmount this row.
			inProgressFailures.set(identity, feedback);
			setMessage(feedback);
		}
		try {
			await onRefresh?.();
		} catch {
			// Keep the move's own outcome visible when the refresh fails.
		}
		setInFlight(false);
	};

	return {
		load: startLoad,
		statuses,
		statusId,
		inFlight,
		message,
		clearMessage,
		choose,
	};
}
