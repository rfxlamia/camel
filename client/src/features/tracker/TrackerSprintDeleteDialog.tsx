import type { RefObject } from "react";
import { api } from "../../api";
import { useShowToast } from "../../shared/ToastContext";
import { failureStatus, versionedSaveError } from "./projectSaveError";
import { BACKLOG } from "./sprintPlanning";
import TrackerConfirmDialog from "./TrackerConfirmDialog";
import type { TrackerSprint } from "./trackerTypes";
import type { useProjectSprints } from "./useProjectSprints";
import { SPRINT_CHANGED, SPRINT_GONE } from "./useStartSprint";

/** Asks before deleting a planned sprint, and deletes it (#409). */
export function TrackerSprintDeleteDialog({
	workspaceId,
	sprint,
	remove,
	onClose,
	focusAfterRef,
}: {
	workspaceId: number;
	sprint: TrackerSprint;
	remove: ReturnType<typeof useProjectSprints>["remove"];
	onClose: () => void;
	/** Takes the focus once the sprint is gone. */
	focusAfterRef: RefObject<HTMLButtonElement | null>;
}) {
	const showToast = useShowToast();
	const { id, name, version } = sprint;
	const confirm = async () => {
		onClose();
		try {
			await remove(id, () => api.deleteTrackerSprint(workspaceId, id, version));
			focusAfterRef.current?.focus();
		} catch (err) {
			if (failureStatus(err) === 404) return showToast(SPRINT_GONE, "error");
			showToast(
				versionedSaveError(err, "Couldn't delete the sprint.", SPRINT_CHANGED),
				"error",
			);
		}
	};
	return (
		<TrackerConfirmDialog
			ariaLabel={`Delete ${name}`}
			title={`Delete ${name}?`}
			description={`Its tasks move to ${BACKLOG}.`}
			onConfirm={confirm}
			onCancel={onClose}
		/>
	);
}
