// #476: the completed Task and Epic above a work item that is about to open.
import { derivePrefix, formatKey } from "../core/tracker-key.js";
import type { DBExecutor } from "../db/kysely.js";

/**
 * What opens: a stored card, a Subtask to be created under `parentId`, or a
 * Task that joins `epicId`.
 */
export type AncestorSubject =
	| { cardId: number }
	| { parentId: number }
	| { epicId: number | null };

export type CompletedAncestor = {
	id: number;
	key: string;
	title: string;
	type: "task" | "epic";
	version: number;
};

type AncestorRow = {
	id: number;
	title: string;
	key_number: number | null;
	version: number;
	status_id: number | null;
	epic_id: number | null;
	project_id: number | null;
	column_id: number | null;
};

/** With `lock`, the row stays as read until the transaction ends. */
async function readRow(
	dbExec: DBExecutor,
	workspaceId: number,
	id: number | null | undefined,
	type: "task" | "epic",
	lock: boolean,
): Promise<AncestorRow | undefined> {
	if (id == null) return undefined;
	return dbExec
		.selectFrom("cards")
		.select([
			"id",
			"title",
			"key_number",
			"version",
			"status_id",
			"epic_id",
			"project_id",
			"column_id",
		])
		.where("id", "=", id)
		.where("workspace_id", "=", workspaceId)
		.where("item_type", "=", type)
		.where("deleted_at", "is", null)
		.$if(lock, (qb) => qb.forUpdate())
		.executeTakeFirst();
}

/**
 * The completed ancestors, nearest first, each with its stored row. A canceled
 * Task is not one, but a Done Epic above it is. `lock` takes both rows, the
 * Task first, whatever their status, so neither completes afterwards.
 */
export async function readCompletedAncestors(
	dbExec: DBExecutor,
	workspaceId: number,
	subject: AncestorSubject,
	{ lock = false } = {},
): Promise<Array<{ ancestor: CompletedAncestor; row: AncestorRow }>> {
	const card =
		"cardId" in subject
			? await dbExec
					.selectFrom("cards")
					.select(["parent_id", "epic_id"])
					.where("id", "=", subject.cardId)
					.where("workspace_id", "=", workspaceId)
					.executeTakeFirst()
			: "parentId" in subject
				? { parent_id: subject.parentId, epic_id: null }
				: { parent_id: null, epic_id: subject.epicId };
	const task = await readRow(
		dbExec,
		workspaceId,
		card?.parent_id,
		"task",
		lock,
	);
	const epicId = task ? task.epic_id : card?.epic_id;
	const epic = await readRow(dbExec, workspaceId, epicId, "epic", lock);

	const statusIds = [task?.status_id, epic?.status_id].filter(
		(id): id is number => id != null,
	);
	if (statusIds.length === 0) return [];
	// Read after the locks: a join would test the status from before a wait.
	const statuses = await dbExec
		.selectFrom("tracker_vocabularies")
		.select(["id", "category", "slot"])
		.where("id", "in", statusIds)
		.execute();
	const statusOf = (row: AncestorRow) =>
		statuses.find((status) => status.id === row.status_id);
	const workspace = await dbExec
		.selectFrom("workspaces")
		.select("name")
		.where("id", "=", workspaceId)
		.executeTakeFirstOrThrow();
	const prefix = derivePrefix(workspace.name);
	const describe = (row: AncestorRow, type: CompletedAncestor["type"]) => ({
		row,
		ancestor: {
			id: row.id,
			key: formatKey(prefix, row.key_number!),
			title: row.title,
			type,
			version: row.version,
		},
	});
	return [
		...(task && statusOf(task)?.category === "completed"
			? [describe(task, "task")]
			: []),
		...(epic && statusOf(epic)?.slot === "done"
			? [describe(epic, "epic")]
			: []),
	];
}
