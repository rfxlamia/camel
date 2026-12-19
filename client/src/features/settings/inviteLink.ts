import { api } from "../../api";

export function inviteLinkUrl(token: string): string {
	return `${window.location.origin}/invite/${token}`;
}

type Ensured = { url: string; created: boolean };

// One in-flight lookup per workspace: POST replaces the link, so two parallel
// "create if missing" calls would hand out a URL the second call invalidates.
const inFlight = new Map<number, Promise<Ensured>>();

/** Returns the active link URL, creating one only when none is active. */
export function ensureInviteLinkUrl(workspaceId: number): Promise<Ensured> {
	const pending = inFlight.get(workspaceId);
	if (pending) return pending;
	const run = (async (): Promise<Ensured> => {
		// One request: the server keeps an active link, so a second admin
		// creating at the same time gets the same link instead of replacing it.
		const res = await api.createInviteLink(workspaceId, { ifMissing: true });
		return { url: inviteLinkUrl(res.link.token), created: res.created };
	})().finally(() => inFlight.delete(workspaceId));
	inFlight.set(workspaceId, run);
	return run;
}

/**
 * Copies the active link, creating one first when needed. The clipboard write
 * is handed the pending text so browsers that expire the click gesture during
 * the network round trip (Safari) still accept it.
 */
export async function copyInviteLink(workspaceId: number): Promise<Ensured> {
	const ensured = ensureInviteLinkUrl(workspaceId);
	if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
		const text = ensured.then((e) => new Blob([e.url], { type: "text/plain" }));
		await navigator.clipboard.write([
			new ClipboardItem({ "text/plain": text }),
		]);
		return ensured;
	}
	const result = await ensured;
	await navigator.clipboard.writeText(result.url);
	return result;
}
