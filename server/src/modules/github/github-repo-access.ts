export type GithubRepoResult =
	| { ok: true; repoId: number; fullName: string }
	| { ok: false; reason: "no_access" | "token_expired" };

const GITHUB_API = "https://api.github.com";
const TIMEOUT_MS = 10_000;

/** Whether this GitHub token can read the repo; 404/403 means it cannot. */
export async function fetchGithubRepo(
	token: string,
	fullName: string,
	fetchFn: typeof fetch = fetch,
): Promise<GithubRepoResult> {
	const res = await fetchFn(`${GITHUB_API}/repos/${fullName}`, {
		headers: {
			Authorization: `Bearer ${token}`,
			Accept: "application/vnd.github+json",
			"X-GitHub-Api-Version": "2022-11-28",
		},
		signal: AbortSignal.timeout(TIMEOUT_MS),
	});
	if (res.status === 404 || res.status === 403) {
		return { ok: false, reason: "no_access" };
	}
	if (res.status === 401) return { ok: false, reason: "token_expired" };
	if (!res.ok) throw new Error(`GitHub repo lookup failed: ${res.status}`);
	const body = (await res.json()) as { id: number; full_name: string };
	return { ok: true, repoId: body.id, fullName: body.full_name };
}
