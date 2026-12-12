import { auth } from "./oauth-bridge.js";

export type GithubTokenResult =
	| { ok: true; token: string }
	| { ok: false; reason: "not_linked" | "reauth" };

type GetAccessToken = (input: {
	body: { providerId: string; userId: string };
}) => Promise<{ accessToken?: string | null }>;

const NOT_LINKED = new Set(["ACCOUNT_NOT_FOUND", "PROVIDER_NOT_SUPPORTED"]);

function errorCode(err: unknown): string | undefined {
	const body = (err as { body?: { code?: unknown } } | null)?.body;
	return typeof body?.code === "string" ? body.code : undefined;
}

/**
 * The user's GitHub token from their GitHub sign-in. Better Auth refreshes an
 * expiring GitHub App user token and stores the new one.
 */
export async function getGithubAccessToken(
	userId: number,
	getAccessToken: GetAccessToken = (input) => auth.api.getAccessToken(input),
): Promise<GithubTokenResult> {
	try {
		const { accessToken } = await getAccessToken({
			body: { providerId: "github", userId: String(userId) },
		});
		return accessToken
			? { ok: true, token: accessToken }
			: { ok: false, reason: "not_linked" };
	} catch (err) {
		const code = errorCode(err);
		if (code && NOT_LINKED.has(code))
			return { ok: false, reason: "not_linked" };
		if (code === "FAILED_TO_GET_ACCESS_TOKEN") {
			return { ok: false, reason: "reauth" };
		}
		throw err;
	}
}
