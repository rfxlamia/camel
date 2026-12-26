// #472 (R1): the workflow of a project is its own live columns when it has any,
// else the live columns of its workspace. Agent boards are not workflows.
import { sql } from "kysely";
import type { DBExecutor } from "../db/kysely.js";

export type HumanColumn = {
	id: number;
	title: string;
	position: number;
	wip_limit: number | null;
	policy: string;
	is_done: boolean;
	is_signable: boolean;
	signable_assignee_id: number | null;
	color: string | null;
	status_role: "backlog" | "todo" | "in_progress";
};

const liveColumns = (dbExec: DBExecutor, workspaceId: number) =>
	dbExec
		.selectFrom("columns")
		.select([
			"id",
			"title",
			"position",
			"wip_limit",
			"policy",
			"is_done",
			"is_signable",
			"signable_assignee_id",
			"color",
			"status_role",
		])
		.where("workspace_id", "=", workspaceId)
		.where("board_id", "is", null)
		.where("retired_at", "is", null)
		.orderBy("position");

/** The live columns a project has of its own; none while it inherits. */
export async function ownColumnIds(
	dbExec: DBExecutor,
	workspaceId: number,
	projectId: number,
): Promise<number[]> {
	const own = await dbExec
		.selectFrom("columns")
		.select("id")
		.where("workspace_id", "=", workspaceId)
		.where("project_id", "=", projectId)
		.where("retired_at", "is", null)
		.orderBy("id")
		.execute();
	return own.map((column) => column.id);
}

/**
 * The live columns of one effective workflow, in position order. Without a
 * project, and for a project without columns of its own, the workspace's.
 */
export async function getHumanColumns(
	dbExec: DBExecutor,
	workspaceId: number,
	projectId: number | null = null,
): Promise<HumanColumn[]> {
	const query = liveColumns(dbExec, workspaceId);
	if (projectId === null) {
		return query.where("project_id", "is", null).execute();
	}
	// The project if it has columns of its own, else NULL.
	return query
		.where(
			sql<boolean>`project_id IS NOT DISTINCT FROM (
				SELECT own.project_id FROM columns AS own
				WHERE own.workspace_id = ${workspaceId}
					AND own.project_id = ${projectId} AND own.retired_at IS NULL
				LIMIT 1)`,
		)
		.execute();
}

/**
 * What a Board shows: the effective columns, each with its owner, and which
 * projects have columns of their own. One query, as for the columns alone.
 */
export async function getBoardColumns(
	dbExec: DBExecutor,
	workspaceId: number,
	projectId: number | null = null,
) {
	const all = await liveColumns(dbExec, workspaceId)
		.select([
			"project_id",
			sql<boolean>`EXISTS (SELECT 1 FROM tracker_projects AS ap
				WHERE ap.id = columns.project_id AND ap.archived_at IS NOT NULL)`.as(
				"archived",
			),
		])
		.execute();
	const owner = all.some((column) => column.project_id === projectId)
		? projectId
		: null;
	// Nobody sees the cards of an archived project, so nothing refers to its columns.
	const ownColumns = all.filter(
		(column) => column.project_id !== null && !column.archived,
	);
	return {
		columns: all.filter((column) => column.project_id === owner),
		ownWorkflowProjectIds: [
			...new Set(ownColumns.flatMap((column) => column.project_id ?? [])),
		],
		/** The workspace Board shows their cards in its own columns. */
		ownColumns,
	};
}

/**
 * The live columns of the workflow that a column belongs to, and whose it is
 * (`null`: the workspace's). `undefined` when it is no live workflow column.
 */
export async function getSiblingColumns(
	dbExec: DBExecutor,
	workspaceId: number,
	columnId: number,
): Promise<{ owner: number | null; columns: HumanColumn[] } | undefined> {
	const column = await dbExec
		.selectFrom("columns")
		.select("project_id")
		.where("id", "=", columnId)
		.where("workspace_id", "=", workspaceId)
		.where("board_id", "is", null)
		.where("retired_at", "is", null)
		.executeTakeFirst();
	if (!column) return undefined;
	const owner = column.project_id;
	return {
		owner,
		columns: await getHumanColumns(dbExec, workspaceId, owner),
	};
}
