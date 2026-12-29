// #557: what a restore locks and looks up. The rows are the deleted ones.
import { sql } from "kysely";
import type { DBTransaction } from "../../db/kysely.js";
import {
	missingFiles,
	selectTrash,
	selectTrashedProjects,
} from "./tracker-trash-read.js";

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
			"c.left_sprint_position",
			"c.position",
			"c.plan_position",
		])
		.orderBy("c.id")
		.forNoKeyUpdate("c")
		.noWait();
}

export type Trashed = Awaited<
	ReturnType<ReturnType<typeof lockTrashed>["executeTakeFirstOrThrow"]>
>;

const byId = <T extends { id: number }>(rows: T[]) =>
	new Map(rows.map((row) => [row.id, row]));
export async function readCards(
	trx: DBTransaction,
	workspaceId: number,
	ids: (number | null)[],
) {
	return byId(
		await trx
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
			.where(sql<boolean>`id=ANY(${ids}::int[])`)
			.execute(),
	);
}

export async function readRestore(
	trx: DBTransaction,
	workspaceId: number,
	cards: Trashed[],
	whole: boolean,
) {
	const parentIds = cards.map((c) => c.parent_id).filter((id) => id !== null);
	const parents = await readCards(trx, workspaceId, parentIds);
	const linked = [...cards, ...parents.values()];
	const epics = await readCards(
		trx,
		workspaceId,
		linked.map((c) => c.epic_id),
	);
	const projects = byId(
		await trx
			.selectFrom("tracker_projects")
			.select(["id", "name", "deleted_at"])
			.where("workspace_id", "=", workspaceId)
			.where(sql<boolean>`id=ANY(${linked.map((c) => c.project_id)}::int[])`)
			.execute(),
	);
	const phases = byId(
		await trx
			.selectFrom("tracker_phases")
			.select(["id", "name", "project_id", "deleted_at"])
			.where(sql<boolean>`id=ANY(${cards.map((c) => c.phase_id)}::int[])`)
			.execute(),
	);
	const sprints = byId(
		await trx
			.selectFrom("tracker_sprints")
			.select(["id", "name", "deleted_at"])
			.where(sql<boolean>`id=ANY(${cards.map((c) => c.left_sprint_id)}::int[])`)
			.execute(),
	);
	const children = new Set(
		(
			await trx
				.selectFrom("cards")
				.select("parent_id")
				.where("deleted_at", "is", null)
				.where(
					sql<boolean>`parent_id=ANY(${cards.filter((c) => c.time_source === "subtasks").map((c) => c.id)}::int[])`,
				)
				.execute()
		).map((c) => c.parent_id),
	);
	const waiting = byId(
		await selectTrash(trx, workspaceId)
			.select(["c.id", "c.key_number"])
			.where("c.item_type", "=", "task")
			.where(sql<boolean>`c.id=ANY(${parentIds}::int[])`)
			.execute(),
	);
	const gone = byId(
		await selectTrashedProjects(trx, workspaceId)
			.innerJoin("cards as c", "c.delete_group", "p.delete_group")
			.select(["c.id", "p.name"])
			.where(sql<boolean>`c.id=ANY(${parentIds}::int[])`)
			.execute(),
	);
	const missing = await missingFiles(
		trx,
		workspaceId,
		whole ? [] : cards.filter((c) => c.column_id !== null).map((c) => c.id),
	);
	return {
		parents,
		epics,
		projects,
		phases,
		sprints,
		children,
		waiting,
		gone,
		missing,
	};
}
