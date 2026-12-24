import type { Driver } from "driver.js";
import { useEffect, useState } from "react";
import { focusPage } from "./focusPage";
import { TrackerMilestoneConvertDialog } from "./TrackerMilestoneConvertDialog";
import { OPEN_MODAL } from "./TrackerProjectTour";
import type { TrackerProject } from "./trackerTypes";
import { useTrackerMilestones } from "./useTrackerMilestones";

interface Props {
	workspaceId: number;
	project: TrackerProject;
	/** Another panel (settings, the tour) is open: keep out of its way. */
	paused: boolean;
	/** Reloads the project so the new phases show. */
	onConverted: () => Promise<unknown>;
}

const dismissedKey = (projectId: number) => `milestone-notice-${projectId}`;
const isDismissed = (projectId: number) => {
	try {
		return sessionStorage.getItem(dismissedKey(projectId)) !== null;
	} catch {
		return false;
	}
};
const dismiss = (projectId: number) => {
	try {
		sessionStorage.setItem(dismissedKey(projectId), "1");
	} catch {
		// Private mode: the notice may come back on the next load.
	}
};

/**
 * Offers a project's managers to convert milestones into phases (#408): a
 * Driver.js popover once per session, then a dialog that renames clashing
 * names. Nothing shows to others, or when every milestone is converted.
 */
export function TrackerMilestoneNotice({
	workspaceId,
	project,
	paused,
	onConverted,
}: Props) {
	const { milestones, reload } = useTrackerMilestones(
		workspaceId,
		project.id,
		project,
	);
	const pending = milestones.filter((m) => !m.converted);
	const hasPending = pending.length > 0 && (project.canManage ?? false);
	const [dialogOpen, setDialogOpen] = useState(false);
	const projectId = project.id;

	useEffect(() => {
		if (!hasPending || paused || dialogOpen || isDismissed(projectId)) return;
		let removed = false;
		let tour: Driver | undefined;
		let dialogTookOver = false;
		const giveWay = ({ target }: FocusEvent) => {
			if (!(target instanceof Element) || !target.closest(OPEN_MODAL)) return;
			dialogTookOver = true;
			tour?.destroy();
		};
		void import("./milestoneNotice")
			.then(({ startMilestoneNotice }) => {
				if (removed) return;
				if (
					document.querySelector(OPEN_MODAL) ||
					document.body.classList.contains("driver-active")
				) {
					return;
				}
				focusPage();
				tour = startMilestoneNotice({
					onConvert: () => {
						dismiss(projectId);
						queueMicrotask(() => setDialogOpen(true));
					},
					onDismiss: () => {
						dismiss(projectId);
						queueMicrotask(() => {
							if (!dialogTookOver) focusPage();
						});
					},
				});
				document.addEventListener("focusin", giveWay);
			})
			.catch(() => {
				// The notice is optional: without it the project still works.
			});
		return () => {
			removed = true;
			document.removeEventListener("focusin", giveWay);
			tour?.destroy();
		};
	}, [hasPending, paused, dialogOpen, projectId]);

	if (!dialogOpen) return null;
	return (
		<TrackerMilestoneConvertDialog
			workspaceId={workspaceId}
			project={project}
			milestones={pending}
			onConverted={() => Promise.all([onConverted(), reload()])}
			onClose={() => {
				dismiss(projectId);
				setDialogOpen(false);
				focusPage();
			}}
		/>
	);
}
