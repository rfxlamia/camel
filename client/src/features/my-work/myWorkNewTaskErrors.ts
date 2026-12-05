import { isSessionError } from "./myWorkSessionPredicate";

export type NewTaskError =
	| { kind: "wip"; field: "columnId"; message: string }
	| { kind: "fields"; fieldErrors: Record<string, string> }
	| { kind: "validation"; message: string }
	| { kind: "columnMissing"; message: string }
	| { kind: "notFound"; message: string }
	| { kind: "network"; retryable: true; message: string }
	| { kind: "server"; message: string }
	| { kind: "session"; message: string };

const NETWORK_MESSAGE =
	"Couldn't create the task. Check your connection and try again.";
const SERVER_MESSAGE = "Something went wrong creating the task.";

/**
 * Pure mapping from a create error to a UI outcome. A 404 "Not found" is only
 * reported as notFound; whether access was lost is decided elsewhere by
 * re-checking membership. Only failures without an HTTP response (fetch
 * TypeError, status 0, non-object throws) map to a retryable network outcome;
 * any other HTTP failure is a non-retryable server outcome.
 */
export function classifyNewTaskError(error: unknown): NewTaskError {
	if (error === null || typeof error !== "object") {
		return { kind: "network", retryable: true, message: NETWORK_MESSAGE };
	}
	const e = error as {
		status?: unknown;
		message?: unknown;
		fieldErrors?: unknown;
	};
	const status = typeof e.status === "number" ? e.status : undefined;
	const message = typeof e.message === "string" ? e.message : "";

	if (isSessionError(error)) {
		return {
			kind: "session",
			message: "Your session has expired. Sign in again to continue.",
		};
	}
	if (status === 409) {
		return { kind: "wip", field: "columnId", message };
	}
	if (status === 400 && e.fieldErrors && typeof e.fieldErrors === "object") {
		return {
			kind: "fields",
			fieldErrors: e.fieldErrors as Record<string, string>,
		};
	}
	if (status === 400) {
		return { kind: "validation", message };
	}
	if (status === 404) {
		if (message.trim().toLowerCase() === "column not found") {
			return { kind: "columnMissing", message };
		}
		return { kind: "notFound", message };
	}
	if (status !== undefined && status >= 500) {
		return { kind: "server", message: SERVER_MESSAGE };
	}
	if (status !== undefined && status >= 400) {
		return { kind: "server", message: message || SERVER_MESSAGE };
	}
	return { kind: "network", retryable: true, message: NETWORK_MESSAGE };
}
