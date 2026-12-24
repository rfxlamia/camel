import { ApiError } from "../../shared/apiRequest";
import type { RollupResult } from "../../shared/trackerRollup";
import { failureStatus } from "./projectSaveError";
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

export const isVersionConflict = (err: unknown) =>
	err instanceof ApiError && err.code === "version_conflict";

/** The server's reason for a refusal, or advice when there is none. */
export function epicSaveError(err: unknown, failure: string, conflict: string) {
	if (isVersionConflict(err)) return conflict;
	const status = failureStatus(err);
	if (status === 0) return `${failure} Check your connection and try again.`;
	return status >= 500 ? `${failure} Try again.` : (err as ApiError).message;
}
