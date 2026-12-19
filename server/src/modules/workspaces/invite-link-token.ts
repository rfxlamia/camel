import { createHash, createHmac, randomBytes } from "node:crypto";
import { config } from "../../config.js";

/** Invite links live for seven days from creation. */
export const INVITE_LINK_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function newInviteLinkNonce(): string {
	return randomBytes(16).toString("hex");
}

/** Deterministic token so owners can copy the same link again. */
export function deriveInviteLinkToken(
	workspaceId: number,
	nonce: string,
	secret: string = config.BETTER_AUTH_SECRET,
): string {
	return createHmac("sha256", secret)
		.update(`${workspaceId}:${nonce}`)
		.digest("base64url");
}

/** Only this digest is used for lookup. */
export function hashInviteLinkToken(token: string): string {
	return createHash("sha256").update(token).digest("hex");
}
