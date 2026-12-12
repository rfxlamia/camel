export type GithubRepoResult =
	| { ok: true; repoId: number; fullName: string }
	| {
			ok: false;
			reason: "no_access" | "not_installed" | "rate_limited" | "token_expired";
	  };

type Failure = Extract<GithubRepoResult, { ok: false }>;

const GITHUB_API = "https://api.github.com";
const TIMEOUT_MS = 10_000;
const PER_PAGE = 100;
const MAX_PAGES = 10;

type Installation = {
	id: number;
	account: { id: number } | null;
	repository_selection: "all" | "selected";
	suspended_at: string | null;
};

/** 401 and rate limits mean the same on every call; null = look further. */
function commonFailure(res: Response): Failure | null {
	if (res.status === 401) return { ok: false, reason: "token_expired" };
	const limited =
		res.status === 429 ||
		(res.status === 403 &&
			(res.headers.get("x-ratelimit-remaining") === "0" ||
				res.headers.has("retry-after")));
	return limited ? { ok: false, reason: "rate_limited" } : null;
}

function get(token: string, path: string, fetchFn: typeof fetch) {
	return fetchFn(`${GITHUB_API}${path}`, {
		headers: {
			Authorization: `Bearer ${token}`,
			Accept: "application/vnd.github+json",
			"X-GitHub-Api-Version": "2022-11-28",
		},
		signal: AbortSignal.timeout(TIMEOUT_MS),
	});
}

/** Pages through a list endpoint; a Failure, or every item read. */
async function readPages<T>(
	token: string,
	path: string,
	key: string,
	fetchFn: typeof fetch,
): Promise<Failure | T[]> {
	const items: T[] = [];
	for (let page = 1; page <= MAX_PAGES; page++) {
		const res = await get(
			token,
			`${path}?per_page=${PER_PAGE}&page=${page}`,
			fetchFn,
		);
		const failure = commonFailure(res);
		if (failure) return failure;
		// Not a GitHub App user token, or no installation visible to it.
		if (res.status === 403 || res.status === 404) {
			return { ok: false, reason: "not_installed" };
		}
		if (!res.ok) throw new Error(`GitHub ${path} failed: ${res.status}`);
		const batch = ((await res.json()) as Record<string, T[]>)[key] ?? [];
		items.push(...batch);
		if (batch.length < PER_PAGE) break;
	}
	return items;
}

/**
 * Webhooks only come from repos the Camel GitHub App is installed on, and
 * any token can read a public repo, so reading the repo is not enough (#269).
 */
async function appInstalledOn(
	token: string,
	repo: { id: number; ownerId: number },
	fetchFn: typeof fetch,
): Promise<Failure | null> {
	const installations = await readPages<Installation>(
		token,
		"/user/installations",
		"installations",
		fetchFn,
	);
	if (!Array.isArray(installations)) return installations;
	for (const inst of installations) {
		if (inst.account?.id !== repo.ownerId || inst.suspended_at) continue;
		if (inst.repository_selection === "all") return null;
		const repos = await readPages<{ id: number }>(
			token,
			`/user/installations/${inst.id}/repositories`,
			"repositories",
			fetchFn,
		);
		if (!Array.isArray(repos)) return repos;
		if (repos.some((r) => r.id === repo.id)) return null;
	}
	return { ok: false, reason: "not_installed" };
}

/** Whether this GitHub token can read the repo and the App is installed on it. */
export async function fetchGithubRepo(
	token: string,
	fullName: string,
	fetchFn: typeof fetch = fetch,
): Promise<GithubRepoResult> {
	const res = await get(token, `/repos/${fullName}`, fetchFn);
	const failure = commonFailure(res);
	if (failure) return failure;
	if (res.status === 404 || res.status === 403) {
		return { ok: false, reason: "no_access" };
	}
	if (!res.ok) throw new Error(`GitHub repo lookup failed: ${res.status}`);
	const body = (await res.json()) as {
		id: number;
		full_name: string;
		owner: { id: number };
	};
	const notInstalled = await appInstalledOn(
		token,
		{ id: body.id, ownerId: body.owner.id },
		fetchFn,
	);
	if (notInstalled) return notInstalled;
	return { ok: true, repoId: body.id, fullName: body.full_name };
}
