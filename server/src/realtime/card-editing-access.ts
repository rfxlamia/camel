import type { Pool, PoolClient } from "pg";
import type { CardEditor } from "./card-editing.js";
export type EditingExecutor = Pick<Pool | PoolClient, "query">;
type Pair = Pick<CardEditor, "cardId" | "userId">;
const key = (pair: Pair) => `${pair.cardId}:${pair.userId}`;
async function authorizedPairs(
	query: EditingExecutor,
	workspaceId: number,
	pairs: Pair[],
): Promise<Set<string>> {
	if (!pairs.length) return new Set();
	const { rows } = await query.query<Pair>(
		`SELECT e.card_id AS "cardId",e.user_id AS "userId"
 FROM unnest($2::integer[],$3::integer[]) AS e(card_id,user_id)
 JOIN cards c ON c.id=e.card_id AND c.workspace_id=$1
 JOIN workspace_members wm ON wm.workspace_id=c.workspace_id AND wm.user_id=e.user_id
 WHERE c.deleted_at IS NULL AND c.column_id IS NOT NULL`,
		[workspaceId, pairs.map((p) => p.cardId), pairs.map((p) => p.userId)],
	);
	return new Set(rows.map(key));
}
export async function canEditCard(
	query: EditingExecutor,
	userId: number,
	workspaceId: number,
	cardId: number,
): Promise<boolean> {
	const pair = { cardId, userId };
	return (await authorizedPairs(query, workspaceId, [pair])).has(key(pair));
}
export async function filterAuthorizedCardEditors(
	query: EditingExecutor,
	workspaceId: number,
	editors: CardEditor[],
): Promise<CardEditor[]> {
	const authorized = await authorizedPairs(query, workspaceId, editors);
	return editors.filter((row) => authorized.has(key(row)));
}
