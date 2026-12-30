import { sql } from "kysely";
import type { DBExecutor, DBTransaction } from "../../db/kysely.js";
import { isArchivedWork } from "../../lib/archived-projects.js";
import { shareWorkspaceLock } from "../../lib/workspace-mutation-lock.js";

/**
 * Workspace-scoped lookup of a live board card. Column-less items (tracker-native
 * rows with `cards.column_id IS NULL`) are not board cards and resolve to `null`,
 * so every `/cards/*` route reports them with its existing 404 not-found shape.
 */
export async function requireBoardCard(
	dbExec: DBExecutor,
	workspaceId: number,
	cardId: number,
) {
	return asBoardCard(
		await boardCardQuery(dbExec, workspaceId, cardId).executeTakeFirst(),
	);
}

/**
 * The same lookup with the card locked `FOR UPDATE`. It locks the workspace
 * first, as project deletion does, so the two cannot deadlock (#532).
 */
export async function lockBoardCard(
	trx: DBTransaction,
	workspaceId: number,
	cardId: number,
) {
	await shareWorkspaceLock(trx, workspaceId);
	return asBoardCard(
		await boardCardQuery(trx, workspaceId, cardId)
			.forUpdate()
			.executeTakeFirst(),
	);
}

function asBoardCard<T extends { column_id: number | null }>(
	row: T | undefined,
) {
	if (!row || row.column_id === null) return null;
	return { ...row, column_id: row.column_id };
}

function boardCardQuery(
	dbExec: DBExecutor,
	workspaceId: number,
	cardId: number,
) {
	return dbExec
		.selectFrom("cards")
		.select([
			"id",
			"title",
			"item_type",
			"parent_id",
			"status_id",
			"column_id",
			"version",
			"started_at",
			"done_at",
			"project_id",
			"epic_id",
			isArchivedWork("cards").as("archived"),
			sql<string | null>`end_date::text`.as("due_date"),
			sql<string | null>`start_date::text`.as("start_date"),
		])
		.where("id", "=", cardId)
		.where("workspace_id", "=", workspaceId)
		.where("column_id", "is not", null)
		.where("deleted_at", "is", null);
}
