// #475: a Task has no Epic or one Epic of its own project.
import type { DBExecutor } from "../db/kysely.js";
import { intField } from "../validators/schemas.js";

export const EPIC_MOVE_MESSAGE =
	"Remove this task from its Epic before moving it to another project.";
const EPIC_PROJECT_MESSAGE = "Choose a project before an Epic.";
const EPIC_CHOICE_MESSAGE = "Choose an Epic from this task's project.";

export const EPIC_DONE_MESSAGE =
	"This task's Epic is Done. Reopen the Epic first.";

/** The `cards_check_epic` trigger refused an open Task under a Done Epic. */
export function isEpicDoneError(error: unknown): boolean {
	const { code, constraint } = (error ?? {}) as Record<string, unknown>;
	return code === "23514" && constraint === "cards_done_epic";
}

const EPIC_ID_MESSAGE = "epicId must be an Epic id or null";

/** Body field `epicId`; the cap is the largest id PostgreSQL can hold. */
export const epicIdField = intField(EPIC_ID_MESSAGE)
	.positive({ error: EPIC_ID_MESSAGE })
	.max(2_147_483_647, { error: EPIC_ID_MESSAGE })
	.nullable();

/** The Epic a create body names; an invalid one is a field error later. */
export function requestedEpicId(epicId: unknown): number | null {
	return epicIdField.safeParse(epicId).data ?? null;
}

type EpicPlacement = { epic_id: number | null; project_id: number | null };

/**
 * Why the Task may not end up with this Epic and project, or `null` when it
 * may. `change` holds only what the request sets. Take the workspace lock and
 * the Task's row lock first; the Epic then stays share-locked until commit, so
 * the `cards_check_epic` trigger agrees with this answer. Whether a Done Epic
 * takes the Task is left to that trigger, because a member may confirm it.
 */
export async function taskEpicError(
	trx: DBExecutor,
	workspaceId: number,
	task: EpicPlacement,
	change: { epicId?: number | null; projectId?: number | null },
): Promise<string | null> {
	const epicId = change.epicId === undefined ? task.epic_id : change.epicId;
	const projectId =
		change.projectId === undefined ? task.project_id : change.projectId;
	if (epicId === null) return null;
	if (epicId === task.epic_id) {
		if (projectId === task.project_id) return null;
		if (change.epicId === undefined) return EPIC_MOVE_MESSAGE;
	}
	if (projectId === null) return EPIC_PROJECT_MESSAGE;
	const epic = await trx
		.selectFrom("cards")
		.select("id")
		.where("id", "=", epicId)
		.where("item_type", "=", "epic")
		.where("workspace_id", "=", workspaceId)
		.where("project_id", "=", projectId)
		.where("deleted_at", "is", null)
		.forShare()
		.executeTakeFirst();
	return epic ? null : EPIC_CHOICE_MESSAGE;
}
