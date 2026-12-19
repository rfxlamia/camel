import { describe, expect, it } from "vitest";
import {
	deriveInviteLinkToken,
	hashInviteLinkToken,
	newInviteLinkNonce,
} from "./invite-link-token.js";

describe("invite link token", () => {
	it("derives the same token for the same inputs", () => {
		expect(deriveInviteLinkToken(1, "n", "s")).toBe(
			deriveInviteLinkToken(1, "n", "s"),
		);
	});
	it("changes with nonce, workspace and secret", () => {
		const base = deriveInviteLinkToken(1, "n", "s");
		expect(deriveInviteLinkToken(1, "m", "s")).not.toBe(base);
		expect(deriveInviteLinkToken(2, "n", "s")).not.toBe(base);
		expect(deriveInviteLinkToken(1, "n", "t")).not.toBe(base);
	});
	it("produces url-safe tokens and distinct nonces", () => {
		expect(deriveInviteLinkToken(1, "n", "s")).toMatch(/^[A-Za-z0-9_-]+$/);
		expect(newInviteLinkNonce()).not.toBe(newInviteLinkNonce());
	});
	it("hashes to 64 hex chars that differ from the token", () => {
		const t = deriveInviteLinkToken(1, "n", "s");
		expect(hashInviteLinkToken(t)).toMatch(/^[0-9a-f]{64}$/);
		expect(hashInviteLinkToken(t)).not.toBe(t);
	});
});
