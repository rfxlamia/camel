import { useRef, useState } from "react";
import { api } from "../../api";
import { useShowToast } from "../../shared/ToastContext";
import { failureStatus, versionedSaveError } from "./projectSaveError";
import type { TrackerSprint } from "./trackerTypes";
import type { useProjectSprints } from "./useProjectSprints";

export const SPRINT_GONE = "This sprint is no longer available.";
export const SPRINT_CHANGED =
	"Someone else changed this sprint first. This is the latest version.";

/** Starts a sprint of the project, one at a time, and says how it went. */
export function useStartSprint(
	workspaceId: number,
	change: ReturnType<typeof useProjectSprints>["change"],
	/** Loads the project's Tasks again. */
	onReload: () => Promise<unknown>,
) {
	const showToast = useShowToast();
	const startingRef = useRef(false);
	const [starting, setStarting] = useState(false);

	const start = async (sprint: TrackerSprint, button: HTMLButtonElement) => {
		if (startingRef.current) return;
		startingRef.current = true;
		setStarting(true);
		const heading = button
			.closest("section")
			?.querySelector<HTMLElement>("[data-planning-group]");
		try {
			await change(() =>
				api.startTrackerSprint(workspaceId, sprint.id, sprint.version),
			);
			// The button goes away.
			const { activeElement } = document;
			if (activeElement === button || activeElement === document.body) {
				heading?.focus();
			}
			showToast(`${sprint.name} started.`, "success");
			// The start took completed and canceled Tasks out of the sprint.
			void onReload();
		} catch (err) {
			showToast(
				failureStatus(err) === 404
					? SPRINT_GONE
					: versionedSaveError(
							err,
							"Couldn't start the sprint.",
							SPRINT_CHANGED,
						),
				"error",
			);
		} finally {
			startingRef.current = false;
			setStarting(false);
		}
	};
	return { starting, start };
}
