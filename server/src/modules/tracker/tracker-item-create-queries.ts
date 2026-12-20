import { sql } from "kysely";
import { positionBetween } from "../../core/position.js";
import { derivePrefix } from "../../core/tracker-key.js";
import type { DBExecutor } from "../../db/kysely.js";

export async function workspacePrefix(
	dbExec: DBExecutor,
	workspaceId: number,
): Promise<string | null> {
	const row = await dbExec
		.selectFrom("workspaces")
		.select("name")
		.where("id", "=", workspaceId)
		.executeTakeFirst();
	return row ? derivePrefix(row.name) : null;
}

export async function endOfBucketPosition(
	dbExec: DBExecutor,
	workspaceId: number,
	projectId: number | null,
	phaseId: number | null,
	includeBoard = false,
): Promise<number> {
	let query = dbExec
		.selectFrom("cards")
		.select(sql<number | null>`max(plan_position)`.as("max_position"))
		.where("workspace_id", "=", workspaceId)
		.where("deleted_at", "is", null);
	if (!includeBoard) query = query.where("column_id", "is", null);
	query =
		projectId === null
			? query.where("project_id", "is", null)
			: query.where("project_id", "=", projectId);
	query =
		phaseId === null
			? query.where("phase_id", "is", null)
			: query.where("phase_id", "=", phaseId);
	const row = await query.executeTakeFirst();
	return positionBetween(row?.max_position ?? null, null);
}

export async function syncLabels(
	dbExec: DBExecutor,
	cardId: number,
	labelIds: number[],
): Promise<void> {
	for (const vocabularyId of [...new Set(labelIds)]) {
		await dbExec
			.insertInto("card_labels")
			.values({ card_id: cardId, vocabulary_id: vocabularyId })
			.onConflict((oc) => oc.doNothing())
			.execute();
	}
}
