import type { DBTransaction } from "../../db/kysely.js";
import { parseCardProjectPhase } from "../../lib/tracker-item-parsers.js";
import {
	LINKED_MOVE_MESSAGE,
	leavesLinkedTasks,
} from "../../lib/work-item-dependencies.js";
import { taskEpicError } from "../../lib/work-item-epic.js";
import { SUBTASK_PLACEMENT_MESSAGE } from "../../lib/work-item-subtasks.js";

type PlacementFields = { project_id?: number | null; phase_id?: number | null };

/**
 * The project and phase columns a card PATCH sets, or why it may not. The
 * card row must be locked. A stale version skips the link and Epic checks, so
 * it is reported as a conflict by the write that follows.
 */
export async function resolveCardPlacement(
	trx: DBTransaction,
	body: Record<string, unknown>,
	workspaceId: number,
	card: {
		id: number;
		item_type: string;
		version: number;
		project_id: number | null;
		epic_id: number | null;
	},
	change: { version: number | undefined; epicId: number | null | undefined },
): Promise<{ fields: PlacementFields } | { error: string }> {
	if (
		card.item_type === "subtask" &&
		("projectId" in body || "phaseId" in body || "epicId" in body)
	) {
		return { error: SUBTASK_PLACEMENT_MESSAGE };
	}
	const parsed =
		"projectId" in body || "phaseId" in body
			? await parseCardProjectPhase(body, workspaceId, card.project_id, trx)
			: {};
	if ("error" in parsed) return { error: parsed.error };
	const { projectId, phaseId } = parsed;
	if (change.version === undefined || change.version === card.version) {
		if (
			projectId !== undefined &&
			(await leavesLinkedTasks(trx, card.id, projectId))
		) {
			return { error: LINKED_MOVE_MESSAGE };
		}
		const error = await taskEpicError(trx, workspaceId, card, {
			epicId: change.epicId,
			projectId,
		});
		if (error) return { error };
	}
	return {
		fields: {
			...(projectId !== undefined && { project_id: projectId }),
			...(phaseId !== undefined && { phase_id: phaseId }),
		},
	};
}
