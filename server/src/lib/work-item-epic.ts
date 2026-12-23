// #475: a Task has no Epic or one Epic of its own project.
import type { DBExecutor } from "../db/kysely.js";
import { intField } from "../validators/schemas.js";

export const EPIC_MOVE_MESSAGE =
	"Remove this task from its Epic before moving it to another project.";
const EPIC_PROJECT_MESSAGE = "Choose a project before an Epic.";
const EPIC_CHOICE_MESSAGE = "Choose an Epic from this task's project.";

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
 * the `cards_check_epic` trigger agrees with this answer.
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
		return projectId === task.project_id ? null : EPIC_MOVE_MESSAGE;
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
