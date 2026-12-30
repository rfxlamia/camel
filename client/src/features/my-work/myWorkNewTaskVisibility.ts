import { matchesMyWorkFuzzySearch } from "./myWorkSearch";
import type { MyWorkViewState } from "./myWorkUtils";

export interface CreatedTaskInfo {
	workspaceId: number;
	columnId: number | null;
	title: string;
	key?: string | null;
	description?: string | null;
	/** Excluded from the Active scope: done board column or done/canceled status. */
	inDoneColumn: boolean;
}

const CANONICAL_KEY = /^([A-Z0-9?]{1,2})-(\d+)$/;
const TRAILING_NUMBER = /(?:^|[-\s])(\d+)$/;

/**
 * Mirrors the server key predicate (`sourceSearchPredicate`): a canonical
 * `AB-12` query must equal the key; otherwise the key number matches as a
 * substring or as the query's trailing number.
 */
function matchesKeySearch(key: string | null | undefined, q: string): boolean {
	const own = key ? CANONICAL_KEY.exec(key) : null;
	if (!own) return false;
	const canonical = CANONICAL_KEY.exec(q.toUpperCase());
	if (canonical) return canonical[1] === own[1] && canonical[2] === own[2];
	return own[2].includes(q) || TRAILING_NUMBER.exec(q)?.[1] === own[2];
}

/** Mirrors the All-scope server ILIKE over title and description plus the key. */
function matchesAllScopeSearch(created: CreatedTaskInfo, q: string): boolean {
	const needle = q.toLowerCase();
	return (
		[created.title, created.description].some(
			(value) => value?.toLowerCase().includes(needle) ?? false,
		) || matchesKeySearch(created.key, q)
	);
}

/** True when the current My Work view filters would hide the new task. */
export function isCreatedTaskHiddenByView(
	view: MyWorkViewState,
	created: CreatedTaskInfo,
): boolean {
	if (view.workspaceId !== "" && view.workspaceId !== created.workspaceId) {
		return true;
	}
	if (
		view.source !== "" &&
		view.source !== (created.columnId != null ? "board" : "tracker")
	)
		return true;
	if (view.scope === "active" && created.inDoneColumn) return true;
	const q = view.q.trim();
	if (!q) return false;
	if (view.scope === "active") {
		return !matchesMyWorkFuzzySearch(
			{
				key: created.key ?? null,
				title: created.title,
				description: created.description ?? null,
			},
			q,
		);
	}
	return !matchesAllScopeSearch(created, q);
}
