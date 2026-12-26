import type { RollupResult } from "../../shared/trackerRollup";
import type { EpicState, TrackerEpic } from "./trackerTypes";

export const EPIC_STATES: Array<{ value: EpicState; label: string }> = [
	{ value: "planned", label: "Planned" },
	{ value: "in_progress", label: "In progress" },
	{ value: "done", label: "Done" },
	{ value: "canceled", label: "Canceled" },
];

/**
 * Whether to offer Done. An Epic without a completed Task never counts as
 * finished; with open Tasks too, the server says what is left.
 */
export function canOfferDone(epic: TrackerEpic, progress: RollupResult) {
	return (
		epic.state === "done" ||
		(progress.kind === "percent" && progress.completed > 0)
	);
}

/** The Epic a new Task may start in; a Done one takes no more. */
export const newTaskEpicId = (epic: TrackerEpic | undefined) =>
	epic && epic.state !== "done" ? epic.id : undefined;
