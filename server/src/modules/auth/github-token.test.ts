import { describe, expect, it, vi } from "vitest";
import { getGithubAccessToken } from "./github-token.js";

function apiError(code: string) {
	return Object.assign(new Error(code), { body: { code } });
}

describe("getGithubAccessToken", () => {
	it("asks Better Auth for the github token of that user", async () => {
		const getAccessToken = vi.fn().mockResolvedValue({ accessToken: "gho_1" });

		const result = await getGithubAccessToken(42, getAccessToken);

		expect(result).toEqual({ ok: true, token: "gho_1" });
		expect(getAccessToken).toHaveBeenCalledWith({
			body: { providerId: "github", userId: "42" },
		});
	});

	it("reports not_linked when the user has no GitHub account", async () => {
		for (const code of ["ACCOUNT_NOT_FOUND", "PROVIDER_NOT_SUPPORTED"]) {
			const getAccessToken = vi.fn().mockRejectedValue(apiError(code));
			expect(await getGithubAccessToken(42, getAccessToken)).toEqual({
				ok: false,
				reason: "not_linked",
			});
		}
		const empty = vi.fn().mockResolvedValue({ accessToken: "" });
		expect(await getGithubAccessToken(42, empty)).toEqual({
			ok: false,
			reason: "not_linked",
		});
	});

	it("reports reauth when the token cannot be refreshed", async () => {
		const getAccessToken = vi
			.fn()
			.mockRejectedValue(apiError("FAILED_TO_GET_ACCESS_TOKEN"));

		expect(await getGithubAccessToken(42, getAccessToken)).toEqual({
			ok: false,
			reason: "reauth",
		});
	});

	it("rethrows anything else", async () => {
		const getAccessToken = vi.fn().mockRejectedValue(new Error("db down"));

		await expect(getGithubAccessToken(42, getAccessToken)).rejects.toThrow(
			"db down",
		);
	});
});
