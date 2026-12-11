/**
 * This client's own successful writes per card, as "sent version → version
 * the server answered". A board card learns its new version only when the
 * board refreshes, so an edit made right after another write to the same
 * card (a checklist toggle, then a due date) would otherwise send the old
 * version and conflict with itself.
 *
 * An editor's version is only moved forward along this chain: from the
 * version it holds, through writes this client made itself. A version that
 * someone else produced is never on the chain, so an editor that has not
 * seen it (a stale panel draft, a checklist loaded before a teammate's
 * change) still sends its old version and gets the 409.
 *
 * Accepted edge: two writes to one card sent before either replies still
 * conflict; the 409 path shows a message and resyncs, so nothing is lost.
 */
const chains = new Map<number, Map<number, number>>();

/** Records that a write sent with `sent` was answered with `returned`. */
export function noteCardWrite(
	cardId: number,
	sent: number,
	returned: number,
): void {
	if (!Number.isFinite(sent) || !Number.isFinite(returned)) return;
	if (returned <= sent) return;
	let chain = chains.get(cardId);
	if (!chain) {
		chain = new Map();
		chains.set(cardId, chain);
	}
	chain.set(sent, returned);
}

/**
 * The version to send for an editor that holds `version`: the end of this
 * client's own write chain starting there, or `version` itself.
 */
export function newestCardVersion(
	cardId: number,
	version: number | undefined,
): number | undefined {
	if (version === undefined || !Number.isFinite(version)) return version;
	const chain = chains.get(cardId);
	let current = version;
	// Bounded: each step strictly increases the version.
	for (let next = chain?.get(current); next !== undefined; ) {
		current = next;
		next = chain?.get(current);
	}
	return current;
}

/** True when this client's own write produced `version` of the card. */
export function isOwnCardVersion(cardId: number, version: number): boolean {
	const chain = chains.get(cardId);
	if (!chain) return false;
	for (const returned of chain.values()) {
		if (returned === version) return true;
	}
	return false;
}

/** Test helper: forget every noted write. */
export function resetCardVersions(): void {
	chains.clear();
}

/**
 * Runs a card write with the version to send for an editor holding `held`,
 * and records the version the server answered.
 */
export async function writeWithCardVersion<
	T extends { version: number } | undefined,
>(
	cardId: number,
	held: number | undefined,
	write: (version: number | undefined) => Promise<T>,
): Promise<T> {
	const sent = newestCardVersion(cardId, held);
	const result = await write(sent);
	if (sent !== undefined && result) noteCardWrite(cardId, sent, result.version);
	return result;
}
