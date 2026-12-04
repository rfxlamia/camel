export type NewTaskError =
	| { kind: "wip"; field: "columnId"; message: string }
	| { kind: "fields"; fieldErrors: Record<string, string> }
	| { kind: "validation"; message: string }
	| { kind: "columnMissing"; message: string }
	| { kind: "notFound"; message: string }
	| { kind: "network"; retryable: true; message: string }
	| { kind: "session"; message: string };

const NETWORK_MESSAGE =
	"Couldn't create the task. Check your connection and try again.";

function isSession(status: number | undefined, code: string | undefined) {
	return (
		status === 401 ||
		code === "unauthorized" ||
		code === "auth_required" ||
		code === "session_expired" ||
		code === "not_authenticated"
	);
}

/**
 * Pure mapping from a create error to a UI outcome. A 404 "Not found" is only
 * reported as notFound; whether access was lost is decided elsewhere by
 * re-checking membership. Unknown errors map to a retryable network outcome.
 */
export function classifyNewTaskError(error: unknown): NewTaskError {
	if (error === null || typeof error !== "object") {
		return { kind: "network", retryable: true, message: NETWORK_MESSAGE };
	}
	const e = error as {
		status?: unknown;
		code?: unknown;
		message?: unknown;
		fieldErrors?: unknown;
	};
	const status = typeof e.status === "number" ? e.status : undefined;
	const code = typeof e.code === "string" ? e.code : undefined;
	const message = typeof e.message === "string" ? e.message : "";

	if (isSession(status, code)) {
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
	return { kind: "network", retryable: true, message: NETWORK_MESSAGE };
}
