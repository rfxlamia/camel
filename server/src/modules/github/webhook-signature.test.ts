import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyGithubSignature } from "./webhook-signature.js";

const secret = "s3cret";
const body = Buffer.from('{"zen":"Keep it logically awesome."}');
const sign = (key: string, raw: Buffer) =>
	`sha256=${createHmac("sha256", key).update(raw).digest("hex")}`;

describe("verifyGithubSignature", () => {
	it("accepts the HMAC-SHA256 GitHub sends", () => {
		expect(verifyGithubSignature(secret, body, sign(secret, body))).toBe(true);
	});

	it("rejects a signature made with another secret", () => {
		expect(verifyGithubSignature(secret, body, sign("other", body))).toBe(
			false,
		);
	});

	it("rejects a signature for a different body", () => {
		const tampered = Buffer.from('{"zen":"changed"}');
		expect(verifyGithubSignature(secret, tampered, sign(secret, body))).toBe(
			false,
		);
	});

	it("rejects a missing header", () => {
		expect(verifyGithubSignature(secret, body, undefined)).toBe(false);
	});

	it("rejects a digest without the sha256= prefix", () => {
		const bare = sign(secret, body).slice("sha256=".length);
		expect(verifyGithubSignature(secret, body, bare)).toBe(false);
	});

	it("rejects wrong-length and multibyte headers without throwing", () => {
		expect(verifyGithubSignature(secret, body, "sha256=abc")).toBe(false);
		const multibyte = `sha256=${"é".repeat(64)}`;
		expect(verifyGithubSignature(secret, body, multibyte)).toBe(false);
	});
});
