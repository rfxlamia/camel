import type { DBTransaction } from "../../db/kysely.js";
import { parseCardProjectPhase } from "../../lib/tracker-item-parsers.js";
import {
	LINKED_MOVE_MESSAGE,
	leavesLinkedTasks,
} from "../../lib/work-item-dependencies.js";

type PlacementFields = { project_id?: number | null; phase_id?: number | null };

/**
 * The project and phase columns a card PATCH sets, or why it may not. The
 * card row must be locked. A stale version skips the link check, so it is
 * reported as a conflict by the write that follows.
 */
export async function resolveCardPlacement(
	trx: DBTransaction,
	body: Record<string, unknown>,
	workspaceId: number,
	card: { id: number; version: number; project_id: number | null },
	version: number | undefined,
): Promise<{ fields: PlacementFields } | { error: string }> {
	const parsed = await parseCardProjectPhase(
		body,
		workspaceId,
		card.project_id,
	);
	if ("error" in parsed) return { error: parsed.error };
	const { projectId, phaseId } = parsed;
	const current = version === undefined || version === card.version;
	if (
		current &&
		projectId !== undefined &&
		(await leavesLinkedTasks(trx, card.id, projectId))
	) {
		return { error: LINKED_MOVE_MESSAGE };
	}
	return {
		fields: {
			...(projectId !== undefined && { project_id: projectId }),
			...(phaseId !== undefined && { phase_id: phaseId }),
		},
	};
}
