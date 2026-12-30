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
/** Task rows also say where the task lives, so the focus picker can open it. */
export type SearchItem = NavigationItem & { columnId?: number | null };
function serializeSearchRow(row: RawNavigationRow): SearchItem {
	const item = serializeNavigationTarget(row);
	return row.kind === "task" ? { ...item, columnId: row.columnId } : item;
}
export async function searchTargets(
	q: Pick<Pool | PoolClient, "query">,
	userId: number,
	workspaceId: number,
	term: string,
): Promise<SearchItem[]> {
	if (!term.trim()) return [];
	const canonical = parseKeyFromUrl(term.toUpperCase());
	const candidate = /^\d+$/.test(term) ? Number(term) : canonical?.keyNumber;
	let keyNumber =
		candidate !== undefined &&
		Number.isSafeInteger(candidate) &&
		candidate > 0 &&
		candidate <= 2147483647
			? candidate
			: null;
	let workspaceName: string | null = null;
	if (canonical && keyNumber !== null) {
		const {
			rows: [workspace],
		} = await q.query<{ name: string }>(
			"SELECT name FROM workspaces WHERE id=$1",
			[workspaceId],
		);
		if (workspace && derivePrefix(workspace.name) === canonical.prefix) {
			workspaceName = workspace.name;
		} else {
			keyNumber = null;
		}
	}
	const { rows } = await q.query<RawNavigationRow>(
		`WITH targets AS (${NAVIGATION_TARGETS}) SELECT ${NAVIGATION_COLUMNS}
 FROM targets t JOIN workspace_members wm ON wm.workspace_id=t.workspace_id AND wm.user_id=$1
 CROSS JOIN LATERAL (SELECT coalesce(t.key_number=$4 AND ($5::text IS NULL OR t.workspace_name=$5), false) AS exact_key) rank
 WHERE t.workspace_id=$2 AND t.kind IN ('task','project')
 AND (t.title ILIKE $3 ESCAPE '\\' OR rank.exact_key)
 ORDER BY rank.exact_key DESC,lower(t.title),t.kind,t.target_id LIMIT 25`,
		[userId, workspaceId, buildSearchPattern(term), keyNumber, workspaceName],
	);
	return rows.map(serializeSearchRow);
}
