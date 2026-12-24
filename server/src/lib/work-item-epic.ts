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

type EpicPlacement = { epic_id: number | null; project_id: number | null };

/**
 * Why the Task may not end up with this Epic and project, or `null` when it
 * may. `change` holds only what the request sets. Take the workspace lock and
 * the Task's row lock first; the Epic then stays share-locked until commit, so
 * the `cards_check_epic` trigger agrees with this answer. A new Task is open,
 * so a Done Epic refuses it here; for a stored Task the trigger decides.
 */
export async function taskEpicError(
	trx: DBExecutor,
	workspaceId: number,
	task: EpicPlacement,
	change: { epicId?: number | null; projectId?: number | null },
	{ isNew = false } = {},
): Promise<string | null> {
	const epicId = change.epicId === undefined ? task.epic_id : change.epicId;
	const projectId =
		change.projectId === undefined ? task.project_id : change.projectId;
	if (epicId === null) return null;
	if (epicId === task.epic_id) {
		return projectId === task.project_id ? null : EPIC_MOVE_MESSAGE;
	}
	if (projectId === null) return EPIC_PROJECT_MESSAGE;
	const epic = await trx
		.selectFrom("cards")
		.select("status_id")
		.where("id", "=", epicId)
		.where("item_type", "=", "epic")
		.where("workspace_id", "=", workspaceId)
		.where("project_id", "=", projectId)
		.where("deleted_at", "is", null)
		.forShare()
		.executeTakeFirst();
	if (!epic) return EPIC_CHOICE_MESSAGE;
	if (!isNew) return null;
	// Read after the lock, so a state change that just committed counts.
	const done = await trx
		.selectFrom("tracker_vocabularies")
		.select("id")
		.where("id", "=", epic.status_id)
		.where("slot", "=", "done")
		.executeTakeFirst();
	return done ? EPIC_DONE_MESSAGE : null;
}
