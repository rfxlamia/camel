import type { Pool, PoolClient } from "pg";
import { derivePrefix, parseKeyFromUrl } from "../../core/tracker-key.js";
import {
	NAVIGATION_COLUMNS,
	NAVIGATION_TARGETS,
	type NavigationItem,
	type RawNavigationRow,
	serializeNavigationTarget,
} from "../../lib/navigation-targets.js";
import { buildSearchPattern } from "../../lib/search-pattern.js";
export async function searchTargets(
	q: Pick<Pool | PoolClient, "query">,
	userId: number,
	workspaceId: number,
	term: string,
): Promise<NavigationItem[]> {
	if (!term.trim()) return [];
	const canonical = parseKeyFromUrl(term.toUpperCase());
	const candidate = /^\d+$/.test(term) ? Number(term) : canonical?.keyNumber;
	const keyNumber =
		candidate !== undefined &&
		Number.isSafeInteger(candidate) &&
		candidate > 0 &&
		candidate <= 2147483647
			? candidate
			: null;
	const { rows } = await q.query<RawNavigationRow>(
		`WITH targets AS (${NAVIGATION_TARGETS}) SELECT ${NAVIGATION_COLUMNS}
 FROM targets t JOIN workspace_members wm ON wm.workspace_id=t.workspace_id AND wm.user_id=$1
 WHERE t.workspace_id=$2 AND t.kind IN ('task','project')
 AND (t.title ILIKE $3 ESCAPE '\\' OR t.key_number=$4)
 ORDER BY lower(t.title),t.kind,t.target_id LIMIT 25`,
		[userId, workspaceId, buildSearchPattern(term), keyNumber],
	);
	return rows
		.filter(
			(row) =>
				!canonical ||
				row.title.toLowerCase().includes(term.toLowerCase()) ||
				derivePrefix(row.workspaceName) === canonical.prefix,
		)
		.map(serializeNavigationTarget);
}
