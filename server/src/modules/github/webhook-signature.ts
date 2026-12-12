import { createHmac, timingSafeEqual } from "node:crypto";

const PREFIX = "sha256=";

/** Checks GitHub's `X-Hub-Signature-256` header against the raw request body. */
export function verifyGithubSignature(
	secret: string,
	rawBody: Buffer,
	header: string | undefined,
): boolean {
	if (!header?.startsWith(PREFIX)) return false;
	const expected = Buffer.from(
		PREFIX + createHmac("sha256", secret).update(rawBody).digest("hex"),
	);
	const received = Buffer.from(header);
	if (received.length !== expected.length) return false;
	return timingSafeEqual(received, expected);
}
