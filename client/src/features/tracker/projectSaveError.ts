import { ApiError } from "../../api";

/** HTTP status of a failed request; 0 when no answer arrived. */
export const failureStatus = (err: unknown): number =>
	err instanceof ApiError ? err.status : 0;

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
	return status === 409 ? conflict : (err as ApiError).message;
}
