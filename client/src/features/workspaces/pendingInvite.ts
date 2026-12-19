// An invite link survives sign-up, sign-in, username setup and the email
// verification redirect (a full-page OAuth round trip, possibly in a new tab),
// so the token waits in localStorage until the invite page consumes it.
const KEY = "camel.pendingInvite";
// Long enough for register, verify and return; short enough that a shared
// browser does not send the next person to someone else's invite.
const MAX_AGE_MS = 2 * 60 * 60 * 1000;
const TOKEN_SHAPE = /^[A-Za-z0-9_-]{43}$/;

export function isInviteToken(value: unknown): value is string {
	return typeof value === "string" && TOKEN_SHAPE.test(value);
}

/** Remembers the latest invite token (last link opened wins). */
export function savePendingInvite(token: string): void {
	if (!isInviteToken(token)) return;
	try {
		localStorage.setItem(KEY, JSON.stringify({ token, savedAt: Date.now() }));
	} catch {
		// Storage unavailable: the user can reopen the link after signing in.
	}
}

export function clearPendingInvite(): void {
	try {
		localStorage.removeItem(KEY);
	} catch {
		// nothing to clear
	}
}

/** Returns the waiting token, or null when absent, malformed or expired. */
export function peekPendingInvite(): string | null {
	try {
		const raw = localStorage.getItem(KEY);
		if (!raw) return null;
		const parsed = JSON.parse(raw) as { token?: unknown; savedAt?: unknown };
		if (
			isInviteToken(parsed.token) &&
			typeof parsed.savedAt === "number" &&
			Date.now() - parsed.savedAt <= MAX_AGE_MS
		) {
			return parsed.token;
		}
		localStorage.removeItem(KEY);
	} catch {
		// unreadable entry: treat as absent
	}
	return null;
}
