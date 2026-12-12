import { describe, expect, it, vi } from "vitest";
import { fetchGithubRepo } from "./github-repo-access.js";

const OWNER_ID = 42;
const REPO = { id: 123, full_name: "Acme/App", owner: { id: OWNER_ID } };

function response(
	status: number,
	body: unknown = {},
	headers: Record<string, string> = {},
) {
	return new Response(JSON.stringify(body), { status, headers });
}

function installation(selection: "all" | "selected", extra = {}) {
	return {
		id: 9,
		account: { id: OWNER_ID },
		repository_selection: selection,
		suspended_at: null,
		...extra,
	};
}

/** Answers by URL path; anything unlisted is a 404. */
function github(routes: Record<string, Response | (() => Response)>) {
	return vi.fn(async (url: string) => {
		const path = new URL(url).pathname;
		const route = routes[path];
		if (!route) return response(404);
		return typeof route === "function" ? route() : route.clone();
	});
}

describe("fetchGithubRepo", () => {
	it("returns the repo when the token can read it and the App covers every repo of the owner", async () => {
		const fetchFn = github({
			"/repos/acme/app": response(200, REPO),
			"/user/installations": response(200, {
				installations: [installation("all")],
			}),
		});

		const result = await fetchGithubRepo("gho_1", "acme/app", fetchFn);

		expect(result).toEqual({ ok: true, repoId: 123, fullName: "Acme/App" });
		const [url, init] = fetchFn.mock.calls[0]!;
		expect(url).toBe("https://api.github.com/repos/acme/app");
		expect(init.headers.Authorization).toBe("Bearer gho_1");
		expect(init.signal).toBeInstanceOf(AbortSignal);
	});

	it("finds the repo among an installation's selected repos", async () => {
		const fetchFn = github({
			"/repos/acme/app": response(200, REPO),
			"/user/installations": response(200, {
				installations: [installation("selected")],
			}),
			"/user/installations/9/repositories": response(200, {
				repositories: [{ id: 7 }, { id: 123 }],
			}),
		});

		expect((await fetchGithubRepo("t", "acme/app", fetchFn)).ok).toBe(true);
	});

	it("reports not_installed when no installation covers the repo", async () => {
		for (const installations of [
			[],
			[installation("all", { account: { id: 1 } })],
			[installation("all", { suspended_at: "2026-12-01T00:00:00Z" })],
			[installation("selected")],
		]) {
			const fetchFn = github({
				"/repos/acme/app": response(200, REPO),
				"/user/installations": response(200, { installations }),
				"/user/installations/9/repositories": response(200, {
					repositories: [{ id: 7 }],
				}),
			});
			expect(await fetchGithubRepo("t", "acme/app", fetchFn)).toEqual({
				ok: false,
				reason: "not_installed",
			});
		}
	});

	it("reports not_installed when GitHub won't list installations for this token", async () => {
		const fetchFn = github({
			"/repos/acme/app": response(200, REPO),
			"/user/installations": response(403),
		});
		expect(await fetchGithubRepo("t", "acme/app", fetchFn)).toEqual({
			ok: false,
			reason: "not_installed",
		});
	});

	it("reports no_access for 404 and 403", async () => {
		for (const status of [404, 403]) {
			const fetchFn = github({ "/repos/acme/app": response(status) });
			expect(await fetchGithubRepo("t", "acme/app", fetchFn)).toEqual({
				ok: false,
				reason: "no_access",
			});
		}
	});

	it("reports rate_limited for 429 and rate-limit 403s on any call", async () => {
		const limited = [
			github({ "/repos/acme/app": response(429) }),
			github({
				"/repos/acme/app": response(403, {}, { "x-ratelimit-remaining": "0" }),
			}),
			github({
				"/repos/acme/app": response(200, REPO),
				"/user/installations": response(403, {}, { "retry-after": "60" }),
			}),
		];
		for (const fetchFn of limited) {
			expect(await fetchGithubRepo("t", "acme/app", fetchFn)).toEqual({
				ok: false,
				reason: "rate_limited",
			});
		}
	});

	it("reports token_expired for 401", async () => {
		const fetchFn = github({ "/repos/acme/app": response(401) });
		expect(await fetchGithubRepo("t", "acme/app", fetchFn)).toEqual({
			ok: false,
			reason: "token_expired",
		});
	});

	it("throws on other failures", async () => {
		const fetchFn = github({ "/repos/acme/app": response(502) });
		await expect(fetchGithubRepo("t", "acme/app", fetchFn)).rejects.toThrow();
	});
});
