// #557: what a restore locks and looks up. The rows are the deleted ones.
import { sql } from "kysely";
import type { DBTransaction } from "../../db/kysely.js";
import { selectTrash } from "./tracker-trash-read.js";

/** Deleted cards still in Trash, locked; NOWAIT, so run in `retryWhileBusy`. */
export function lockTrashed(trx: DBTransaction, workspaceId: number) {
	return selectTrash(trx, workspaceId)
		.select([
			"c.id",
			"c.key_number",
			"c.title",
			"c.item_type",
			"c.version",
			"c.project_id",
			"c.epic_id",
			"c.phase_id",
			"c.sprint_id",
			"c.parent_id",
			"c.column_id",
			"c.time_source",
			"c.status_id",
			"c.deleted_at",
			"c.left_sprint_id",
			"c.position",
		])
		.orderBy("c.id")
		.forNoKeyUpdate("c")
		.noWait();
}

export type Trashed = Awaited<
	ReturnType<ReturnType<typeof lockTrashed>["executeTakeFirstOrThrow"]>
>;

/** A card in any state. */
export const readCard = (
	trx: DBTransaction,
	workspaceId: number,
	id: number | null,
) =>
	trx
		.selectFrom("cards")
		.select([
			"id",
			"key_number",
			"title",
			"item_type",
			"project_id",
			"epic_id",
			"deleted_at",
		])
		.where("workspace_id", "=", workspaceId)
		.where("id", "=", id)
		.executeTakeFirst();

export async function projectIsLive(trx: DBTransaction, id: number) {
	const row = await trx
		.selectFrom("tracker_projects")
		.select("id")
		.where("id", "=", id)
		.where("deleted_at", "is", null)
		.executeTakeFirst();
	return row !== undefined;
}

/** `live` is false for a deleted phase and for one of another project. */
export async function readPhase(
	trx: DBTransaction,
	id: number,
	projectId: number | null,
) {
	const row = await trx
		.selectFrom("tracker_phases")
		.select(["name", "project_id", "deleted_at"])
		.where("id", "=", id)
		.executeTakeFirst();
	return {
		name: row?.name ?? "",
		live: row?.deleted_at === null && row.project_id === projectId,
	};
}

export async function sprintName(trx: DBTransaction, id: number) {
	const row = await trx
		.selectFrom("tracker_sprints")
		.select("name")
		.where("id", "=", id)
		.executeTakeFirst();
	return row?.name ?? null;
}

export async function hasLiveSubtasks(trx: DBTransaction, taskId: number) {
	const row = await trx
		.selectFrom("cards")
		.select(sql<number>`1`.as("one"))
		.where("parent_id", "=", taskId)
		.where("deleted_at", "is", null)
		.limit(1)
		.executeTakeFirst();
	return row !== undefined;
}

/** Every stored link of a Task, also to deleted ones. */
export const linksOf = (trx: DBTransaction, taskId: number) =>
	trx
		.selectFrom("tracker_dependencies")
		.select(["predecessor_id", "successor_id", "project_id"])
		.where((eb) =>
			eb.or([
				eb("predecessor_id", "=", taskId),
				eb("successor_id", "=", taskId),
			]),
		)
		.orderBy("predecessor_id")
		.orderBy("successor_id")
		.execute();
