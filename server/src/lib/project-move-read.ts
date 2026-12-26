// What the previews of a move out of a project read (#478), for a Task and for
// an Epic with its Tasks.
import { createHash } from "node:crypto";
import { formatCardKey } from "../core/tracker-key.js";
import type { DBTransaction } from "../db/kysely.js";

export type Named = { id: number; name: string };
export type TaskRef = { id: number; key: string | null; title: string };

export const named = (id: number | null, name: string | null): Named | null =>
	id === null || name === null ? null : { id, name };

export const taskRef = (
	workspaceName: string,
	id: number,
	keyNumber: number | null,
	title: string,
): TaskRef => ({ id, key: formatCardKey(workspaceName, keyNumber), title });

/** Changes with anything the preview shows. */
export const previewToken = (preview: object): string =>
	createHash("sha256").update(JSON.stringify(preview)).digest("hex");

/** The projects in list order, which a move dialog offers (#472). */
export function selectProjects(trx: DBTransaction, workspaceId: number) {
	return trx
		.selectFrom("tracker_projects")
		.select(["id", "name"])
		.where("workspace_id", "=", workspaceId)
		.where("deleted_at", "is", null)
		.where("archived_at", "is", null)
		.orderBy("position")
		.orderBy("id")
		.execute();
}

/**
 * Cards of a workspace with where they are: column, project, live phase and
 * current sprint, also a planned one that is hidden just now.
 */
export function selectPlacedCards(trx: DBTransaction, workspaceId: number) {
	return trx
		.selectFrom("cards as c")
		.innerJoin("workspaces as w", "w.id", "c.workspace_id")
		.leftJoin("tracker_projects as pr", "pr.id", "c.project_id")
		.leftJoin("columns as col", "col.id", "c.column_id")
		.leftJoin("tracker_phases as ph", (join) =>
			join.onRef("ph.id", "=", "c.phase_id").on("ph.deleted_at", "is", null),
		)
		.leftJoin("tracker_sprints as s", (join) =>
			join
				.onRef("s.id", "=", "c.sprint_id")
				.on("s.ended_at", "is", null)
				.on("s.deleted_at", "is", null),
		)
		.select([
			"c.id",
			"c.title",
			"c.key_number",
			"w.name as workspace_name",
			"pr.name as project_name",
			"col.id as column_id",
			"col.title as column_name",
			"ph.id as phase_id",
			"ph.name as phase_name",
			"s.id as sprint_id",
			"s.name as sprint_name",
		])
		.where("c.workspace_id", "=", workspaceId);
}

/** The live Subtasks of the Tasks, which follow them. */
export function selectSubtasks(trx: DBTransaction, taskIds: number[]) {
	return trx
		.selectFrom("cards")
		.select(["id", "parent_id", "key_number", "title"])
		.where("parent_id", "in", taskIds)
		.where("deleted_at", "is", null)
		.orderBy("id")
		.execute();
}
