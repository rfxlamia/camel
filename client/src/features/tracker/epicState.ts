import type { RollupResult } from "../../shared/trackerRollup";
import type { IdFilter } from "./projectFilter";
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

/** The Epic a new Task may start in under a filter; a Done one takes no more. */
export function newTaskEpicId(filter: IdFilter | null, epics: TrackerEpic[]) {
	if (typeof filter !== "number") return undefined;
	// Until the list is here, trust the id, as the filters do.
	const epic = epics.find(({ id }) => id === filter);
	return epic?.state === "done" ? undefined : filter;
}
