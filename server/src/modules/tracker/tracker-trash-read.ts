// #557: what is in a workspace's Trash. The list and a restore share it.
import { sql } from "kysely";
import type { DBExecutor } from "../../db/kysely.js";

export const TRASH_DAYS = 30;

/**
 * Cards deleted in the last 30 days, without those of an agent board, which
 * are not listed and cannot be restored. A retired column counts as any other.
 */
export function selectTrash(dbExec: DBExecutor, workspaceId: number) {
	return dbExec
		.selectFrom("cards as c")
		.leftJoin("columns as col", "col.id", "c.column_id")
		.where("c.workspace_id", "=", workspaceId)
		.where(
			sql<boolean>`c.deleted_at > now() - make_interval(days => ${TRASH_DAYS})`,
		)
		.where("col.board_id", "is", null);
}

/** What a group is called: rows from before #557 only share their time. */
export const groupOf = sql<string>`COALESCE(c.delete_group::text,
	'at:' || c.deleted_at::text)`;
