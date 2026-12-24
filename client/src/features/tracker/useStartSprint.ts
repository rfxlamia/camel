import { useCallback, useRef, useState } from "react";
import { api } from "../../api";
import { useShowToast } from "../../shared/ToastContext";
import { failureStatus, versionedSaveError } from "./projectSaveError";
import type { SprintStartDialogProps } from "./SprintStartDialog";
import type { TrackerSprint } from "./trackerTypes";
import type { useProjectSprints } from "./useProjectSprints";

export const SPRINT_GONE = "This sprint is no longer available.";
export const SPRINT_CHANGED =
	"Someone else changed this sprint first. This is the latest version.";

/**
 * Starts a sprint of the project, one at a time, and says how it went. When
 * people still owe estimates they were asked for, it first shows a dialog.
 */
export function useStartSprint(
	workspaceId: number,
	change: ReturnType<typeof useProjectSprints>["change"],
	/** Loads the project's Tasks again. */
	onReload: () => Promise<unknown>,
	usesEstimates: boolean,
) {
	const showToast = useShowToast();
	const startingRef = useRef(false);
	const [starting, setStarting] = useState(false);
	const [dialog, setDialog] = useState<SprintStartDialogProps | null>(null);

	const release = useCallback(() => {
		startingRef.current = false;
		setStarting(false);
		setDialog(null);
	}, []);

	/** Whose answers are missing. Not knowing does not hold a start up. */
	const waitingFor = async (sprint: TrackerSprint): Promise<string[]> => {
		if (!usesEstimates) return [];
		try {
			const { people } = await api.listAskablePeople(workspaceId, {
				sprintId: sprint.id,
			});
			return people
				.filter(({ asked }) => asked > 0)
				.map(({ displayName }) => displayName);
		} catch {
			return [];
		}
	};

	const send = async (
		sprint: TrackerSprint,
		button: HTMLButtonElement,
		heading: HTMLElement | null | undefined,
	) => {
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
			release();
		}
	};

	const start = async (sprint: TrackerSprint, button: HTMLButtonElement) => {
		if (startingRef.current) return;
		startingRef.current = true;
		setStarting(true);
		const heading = button
			.closest("section")
			?.querySelector<HTMLElement>("[data-planning-group]");
		const names = await waitingFor(sprint);
		// Planning may have gone off meanwhile.
		if (!startingRef.current) return;
		if (names.length === 0) return send(sprint, button, heading);
		setDialog({
			sprintName: sprint.name,
			names,
			onStart: () => {
				setDialog(null);
				void send(sprint, button, heading);
			},
			onCancel: release,
		});
	};
	return { starting, start, dialog, release };
}
