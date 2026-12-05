/**
 * True when an error means the user's session is gone: HTTP 401 or one of the
 * known auth error codes. Shared by My Work load, detail and create paths.
 */
export function isSessionError(error: unknown): boolean {
	if (error === null || typeof error !== "object") return false;
	const candidate = error as { status?: unknown; code?: unknown };
	return (
		candidate.status === 401 ||
		candidate.code === "unauthorized" ||
		candidate.code === "auth_required" ||
		candidate.code === "session_expired" ||
		candidate.code === "not_authenticated"
	);
}
