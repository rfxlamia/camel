// #557: what is in a workspace's Trash. The list and a restore share it.
import { sql } from "kysely";
import type { DBExecutor } from "../../db/kysely.js";

export const TRASH_DAYS = 30;

export const DELETIONS = [
	"delete",
	"tracker_item_deleted",
	"tracker_epic_deleted",
];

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
		.where("col.board_id", "is", null)
		.where("c.purged_at", "is", null);
}

/** Whether the card with this key was purged (#559). */
export async function wasPurged(
	dbExec: DBExecutor,
	workspaceId: number,
	keyNumber: number,
): Promise<boolean> {
	const row = await dbExec
		.selectFrom("cards")
		.select("id")
		.where("workspace_id", "=", workspaceId)
		.where("key_number", "=", keyNumber)
		.where("purged_at", "is not", null)
		.executeTakeFirst();
	return row !== undefined;
}

/**
 * Whether the purge already took a card that was deleted together with one of
 * these, so that the group cannot come back whole.
 */
export async function groupIsPurged(
	dbExec: DBExecutor,
	workspaceId: number,
	ids: number[],
): Promise<boolean> {
	const { rows } = await sql`
		SELECT 1 FROM cards AS p
		WHERE p.workspace_id = ${workspaceId} AND p.purged_at IS NOT NULL
			AND COALESCE(p.delete_group::text, 'at:' || p.deleted_at::text) IN (
				SELECT ${groupOf} FROM cards AS c WHERE c.id = ANY(${ids}::int[])
			)
		LIMIT 1`.execute(dbExec);
	return rows.length > 0;
}

/**
 * Deleted projects that can come back (#564). Those from before have no group:
 * nothing says what was deleted with them.
 */
export function selectTrashedProjects(dbExec: DBExecutor, workspaceId: number) {
	return dbExec
		.selectFrom("tracker_projects as p")
		.where("p.workspace_id", "=", workspaceId)
		.where("p.delete_group", "is not", null)
		.where("p.purged_at", "is", null)
		.where(
			sql<boolean>`p.deleted_at > now() - make_interval(days => ${TRASH_DAYS})`,
		);
}

/** Whether this project was purged. */
export async function projectWasPurged(
	dbExec: DBExecutor,
	workspaceId: number,
	id: number,
): Promise<boolean> {
	const row = await dbExec
		.selectFrom("tracker_projects")
		.select("id")
		.where("workspace_id", "=", workspaceId)
		.where("id", "=", id)
		.where("purged_at", "is not", null)
		.executeTakeFirst();
	return row !== undefined;
}

/** Whether `c` was deleted with a project, which alone brings it back. */
export const wentWithProject = sql<boolean>`EXISTS (
	SELECT 1 FROM tracker_projects AS gone
	WHERE gone.workspace_id = c.workspace_id
		AND gone.delete_group = c.delete_group)`;

/** The project in Trash that one of these cards was deleted with. */
export const projectOfGroup = (
	dbExec: DBExecutor,
	workspaceId: number,
	cardIds: number[],
) =>
	selectTrashedProjects(dbExec, workspaceId)
		.innerJoin("cards as c", "c.delete_group", "p.delete_group")
		.select("p.name")
		.where("c.id", "in", cardIds)
		.executeTakeFirst();

/** What a group is called: rows from before #557 only share their time. */
export const groupOf = sql<string>`COALESCE(c.delete_group::text,
	'at:' || c.deleted_at::text)`;

/**
 * A card deleted before #557 has no entry naming it, and the Board removed its
 * files then. Only a placed card could have had them removed that way.
 */
export async function missingFiles(
	dbExec: DBExecutor,
	workspaceId: number,
	ids: number[],
) {
	const missing = new Set(ids);
	if (!ids.length) return missing;
	const rows = await dbExec
		.selectFrom("card_events")
		.select([
			"card_id",
			sql<number | null>`(payload->>'cardId')::int`.as("payloadId"),
		])
		.where("workspace_id", "=", workspaceId)
		.where("event_type", "in", DELETIONS)
		.where(
			sql<boolean>`(card_id=ANY(${ids}::int[]) OR (payload->>'cardId')::int=ANY(${ids}::int[]))`,
		)
		.execute();
	for (const row of rows) {
		if (row.card_id !== null) missing.delete(row.card_id);
		if (row.payloadId !== null) missing.delete(row.payloadId);
	}
	return missing;
}
