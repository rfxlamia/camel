import { describe, expect, it, vi } from "vitest";
import { fetchGithubRepo } from "./github-repo-access.js";

function response(status: number, body: unknown = {}) {
	return new Response(JSON.stringify(body), { status });
}

describe("fetchGithubRepo", () => {
	it("returns the repo id and canonical name when the token can read it", async () => {
		const fetchFn = vi
			.fn()
			.mockResolvedValue(response(200, { id: 123, full_name: "Acme/App" }));

		const result = await fetchGithubRepo("gho_1", "acme/app", fetchFn);

		expect(result).toEqual({ ok: true, repoId: 123, fullName: "Acme/App" });
		const [url, init] = fetchFn.mock.calls[0]!;
		expect(url).toBe("https://api.github.com/repos/acme/app");
		expect(init.headers.Authorization).toBe("Bearer gho_1");
		expect(init.signal).toBeInstanceOf(AbortSignal);
	});

	it("reports no_access for 404 and 403", async () => {
		for (const status of [404, 403]) {
			const fetchFn = vi.fn().mockResolvedValue(response(status));
			expect(await fetchGithubRepo("t", "acme/app", fetchFn)).toEqual({
				ok: false,
				reason: "no_access",
			});
		}
	});

	it("reports token_expired for 401", async () => {
		const fetchFn = vi.fn().mockResolvedValue(response(401));
		expect(await fetchGithubRepo("t", "acme/app", fetchFn)).toEqual({
			ok: false,
			reason: "token_expired",
		});
	});

	it("throws on other failures", async () => {
		const fetchFn = vi.fn().mockResolvedValue(response(502));
		await expect(fetchGithubRepo("t", "acme/app", fetchFn)).rejects.toThrow();
	});
});
