/**
 * The newest card version this client has received from its own successful
 * writes, per card id. A board card only learns a new version when the board
 * refreshes, so an edit made right after another write to the same card (a
 * checklist toggle, then a due date) would otherwise send the old version and
 * conflict with itself.
 *
 * Only versions from this client's own write replies go in, and a reply of N
 * means the server was at N - 1 just before, so taking the max never skips
 * over another user's write: a genuinely stale edit still gets a 409.
 *
 * Accepted edge: two writes to one card sent before either replies still
 * conflict; the 409 path shows a message and resyncs, so nothing is lost.
 */
const latest = new Map<number, number>();

export function noteCardVersion(cardId: number, version: number): void {
	if (!Number.isFinite(version)) return;
	const known = latest.get(cardId);
	if (known === undefined || version > known) latest.set(cardId, version);
}

export function latestCardVersion(cardId: number): number | undefined {
	return latest.get(cardId);
}

/** The newer of `version` and the newest one noted for the card. */
export function newestCardVersion(
	cardId: number,
	version: number | undefined,
): number | undefined {
	const known = latest.get(cardId);
	if (known === undefined) return version;
	if (version === undefined || !Number.isFinite(version)) return known;
	return Math.max(version, known);
}

/** Test helper: forget every noted version. */
export function resetCardVersions(): void {
	latest.clear();
}
