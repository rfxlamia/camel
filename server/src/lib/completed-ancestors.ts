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
	| { epicId: number | null }
	/** Deleted cards that come back together. */
	| { cardIds: number[] };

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

type Ancestors = { tasks: AncestorRow[]; epics: AncestorRow[] };

async function ancestorsOfOne(
	dbExec: DBExecutor,
	workspaceId: number,
	subject: Exclude<AncestorSubject, { cardIds: number[] }>,
	lock: boolean,
): Promise<Ancestors> {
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
	return { tasks: task ? [task] : [], epics: epic ? [epic] : [] };
}

/**
 * Only open cards put work under an ancestor. A parent that is deleted itself
 * still names the Epic its Subtask would end up in.
 */
async function ancestorsOfSet(
	dbExec: DBExecutor,
	workspaceId: number,
	cardIds: number[],
	lock: boolean,
): Promise<Ancestors> {
	const cards = await dbExec
		.selectFrom("cards as c")
		.leftJoin("tracker_vocabularies as st", "st.id", "c.status_id")
		.leftJoin("cards as p", "p.id", "c.parent_id")
		.select(["c.parent_id", "c.epic_id", "p.epic_id as parentEpicId"])
		.where("c.workspace_id", "=", workspaceId)
		.where("c.id", "in", cardIds)
		.where((eb) =>
			eb.or([
				eb("st.category", "is", null),
				eb("st.category", "not in", ["completed", "canceled"]),
			]),
		)
		.execute();
	const rows = async (ids: (number | null)[], type: "task" | "epic") => {
		const found: AncestorRow[] = [];
		const unique = [...new Set(ids.filter((id): id is number => id !== null))];
		for (const id of unique.sort((a, b) => a - b)) {
			const row = await readRow(dbExec, workspaceId, id, type, lock);
			if (row) found.push(row);
		}
		return found;
	};
	// Tasks first, then Epics, as for one card.
	const tasks = await rows(
		cards.map((card) => card.parent_id),
		"task",
	);
	const epics = await rows(
		cards.flatMap((card) => [card.epic_id, card.parentEpicId]),
		"epic",
	);
	return { tasks, epics };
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
	const { tasks, epics } =
		"cardIds" in subject
			? await ancestorsOfSet(dbExec, workspaceId, subject.cardIds, lock)
			: await ancestorsOfOne(dbExec, workspaceId, subject, lock);

	const statusIds = [...tasks, ...epics]
		.map((row) => row.status_id)
		.filter((id): id is number => id != null);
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
		...tasks
			.filter((row) => statusOf(row)?.category === "completed")
			.map((row) => describe(row, "task")),
		...epics
			.filter((row) => statusOf(row)?.slot === "done")
			.map((row) => describe(row, "epic")),
	];
}
