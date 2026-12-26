import { ApiError } from "../../api";

/** HTTP status of a failed request; 0 when no answer arrived. */
export const failureStatus = (err: unknown): number =>
	err instanceof ApiError ? err.status : 0;

/**
 * The server's reason when it refused a write, otherwise null: a missing right,
 * a running sprint that keeps the project from changing, or its archive.
 */
export const refusalReason = (err: unknown): string | null =>
	err instanceof ApiError &&
	(err.status === 403 ||
		err.code === "sprint_running" ||
		err.code === "project_archived")
		? err.message
		: null;

/** What to tell the person when saving something of a project failed. */
export function projectSaveError(
	err: unknown,
	/** What did not work, as a full sentence. */
	failure: string,
	/** Shown when someone else changed the project first. */
	conflict: string,
): string {
	const status = failureStatus(err);
	if (status === 0) return `${failure} Check your connection and try again.`;
	if (status >= 500) return `${failure} Try again.`;
	return status === 409
		? (refusalReason(err) ?? conflict)
		: (err as ApiError).message;
}

export const isVersionConflict = (err: unknown) =>
	err instanceof ApiError && err.code === "version_conflict";

/** The server's reason for a refusal, or advice when there is none. */
export function versionedSaveError(
	err: unknown,
	failure: string,
	conflict: string,
) {
	if (isVersionConflict(err)) return conflict;
	const status = failureStatus(err);
	if (status === 0) return `${failure} Check your connection and try again.`;
	return status >= 500 ? `${failure} Try again.` : (err as ApiError).message;
}
