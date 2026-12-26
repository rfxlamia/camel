import { derivePrefix, formatKey } from "../../core/tracker-key.js";
import type { DBExecutor } from "../../db/kysely.js";
import { notArchived } from "../../lib/archived-projects.js";

export interface ActiveFocus {
	key: string;
	title: string;
}

/**
 * What each member has an unfinished Focus session on (running, paused or
 * ready). Session time is not read: it is never effort (#414). A deleted item,
 * an Epic, an agent board card and an item of an archived project are not named.
 */
export async function loadActiveFocus(
	executor: DBExecutor,
	workspaceId: number,
): Promise<Map<number, ActiveFocus>> {
	const rows = await executor
		.selectFrom("focus_sessions as fs")
		.innerJoin("cards as c", (join) =>
			join
				.onRef("c.id", "=", "fs.task_id")
				.onRef("c.workspace_id", "=", "fs.workspace_id"),
		)
		.innerJoin("workspaces as w", "w.id", "fs.workspace_id")
		.leftJoin("columns as col", "col.id", "c.column_id")
		.select([
			"fs.user_id",
			"c.key_number",
			"c.title",
			"w.name as workspace_name",
		])
		.where("fs.workspace_id", "=", workspaceId)
		.where("fs.state", "<>", "finished")
		.where("c.deleted_at", "is", null)
		.where("c.item_type", "<>", "epic")
		.where("c.key_number", "is not", null)
		.where("col.board_id", "is", null)
		.where(notArchived)
		.execute();
	return new Map(
		rows.map((row) => [
			row.user_id,
			{
				key: formatKey(derivePrefix(row.workspace_name), row.key_number!),
				title: row.title,
			},
		]),
	);
}
