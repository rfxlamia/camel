import { useRef, useState } from "react";
import { ApiError, api } from "../../api";
import type { ShowToast } from "../../shared/ToastContext";
import { refusalReason } from "./projectSaveError";
import type { TrackerProject } from "./trackerTypes";
import type { TrackerProjectData } from "./useTrackerProjectData";

export interface UseTrackerProjectIconOptions {
	workspaceId: number | null;
	project: TrackerProject | undefined;
	showToast: ShowToast;
	loadData: () => Promise<unknown>;
	showRefusal: TrackerProjectData["showRefusal"];
	updateProjectInState: TrackerProjectData["updateProjectInState"];
}

/** Set, change or clear the open project's icon from the project page. */
export function useTrackerProjectIcon({
	workspaceId,
	project,
	showToast,
	loadData,
	showRefusal,
	updateProjectInState,
}: UseTrackerProjectIconOptions) {
	const [iconDialogOpen, setIconDialogOpen] = useState(false);
	const [savingIcon, setSavingIcon] = useState(false);
	const savingRef = useRef(false);

	const openIconDialog = () => setIconDialogOpen(true);
	const closeIconDialog = () => {
		if (savingRef.current) return;
		setIconDialogOpen(false);
	};

	const saveIcon = async (icon: string | null) => {
		if (workspaceId === null || !project || savingRef.current) return;
		savingRef.current = true;
		setSavingIcon(true);
		try {
			const updated = await api.updateTrackerProject(workspaceId, project.id, {
				name: project.name,
				version: project.version,
				icon,
			});
			// The PATCH response carries no phases; keep the ones on screen.
			updateProjectInState({ ...updated, phases: project.phases });
			setIconDialogOpen(false);
		} catch (err) {
			if (err instanceof ApiError && err.code === "version_conflict") {
				showToast(
					"Someone else updated this project first — refreshed.",
					"warning",
				);
				setIconDialogOpen(false);
				await loadData();
			} else if (refusalReason(err) !== null) {
				setIconDialogOpen(false);
				await showRefusal(err);
			} else {
				showToast(
					"Couldn't update the project icon. Check your connection and try again.",
					"error",
				);
			}
		} finally {
			savingRef.current = false;
			setSavingIcon(false);
		}
	};

	return {
		iconDialogOpen,
		savingIcon,
		openIconDialog,
		closeIconDialog,
		saveIcon,
	};
}
