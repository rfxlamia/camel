// #472 (R3): who may change the columns of a workflow. Any member changes the
// workspace's columns; a project's columns are shared settings of the project.
import type { DBExecutor } from "../../db/kysely.js";
import {
	checkProjectManager,
	manageRefusal,
} from "../../lib/project-manage-access.js";

export type ColumnActor = { id: number; role: string };

export type ColumnRefusal =
	| { kind: "not_found"; error: string }
	| { kind: "forbidden"; error: string };

/**
 * Why the actor may not change columns owned by `owner` (`null`: the
 * workspace), else null. A column of a deleted project does not exist.
 */
export async function columnRefusal(
	trx: DBExecutor,
	workspaceId: number,
	actor: ColumnActor,
	owner: number | null,
): Promise<ColumnRefusal | null> {
	if (owner === null) return null;
	const access = await checkProjectManager(
		trx,
		workspaceId,
		actor.id,
		actor.role,
		owner,
	);
	if (access === "ok") return null;
	return access === "not_found"
		? { kind: "not_found", error: "column not found" }
		: { kind: "forbidden", error: manageRefusal("change its columns").error };
}
