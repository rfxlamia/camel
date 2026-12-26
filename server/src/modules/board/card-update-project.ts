import type { AuthUser } from "../../auth.js";
import type { DBTransaction } from "../../db/kysely.js";
import type { ColumnChoices, MappingCard } from "../../lib/column-mapping.js";
import {
	type ProjectMove,
	settleTaskPlacement,
} from "../../lib/project-move.js";
import { parseCardProjectPhase } from "../../lib/tracker-item-parsers.js";
import { SUBTASK_PLACEMENT_MESSAGE } from "../../lib/work-item-subtasks.js";

type PlacementFields = {
	project_id?: number | null;
	phase_id?: number | null;
	epic_id?: null;
};

/**
 * The project and phase columns a card PATCH sets, why it may not, or the move
 * it still has to confirm (#478). The card row must be locked. A stale version
 * skips the question and the Epic check, so it is reported as a conflict by the
 * write that follows.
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
	change: {
		actor: AuthUser;
		version: number | undefined;
		epicId: number | null | undefined;
		confirmMove: string | undefined;
		moveColumns: ColumnChoices;
	},
): Promise<
	| { fields: PlacementFields; leftProject: boolean; moves: MappingCard[] }
	| { error: string }
	| { move: ProjectMove }
> {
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
	let settled = {
		leftProject: false,
		clearsEpic: false,
		moves: [] as MappingCard[],
	};
	if (change.version === undefined || change.version === card.version) {
		const answer = await settleTaskPlacement(trx, {
			workspaceId,
			actor: change.actor,
			card,
			projectId,
			epicId: change.epicId,
			confirmed: change.confirmMove,
			columns: change.moveColumns,
		});
		if (!("clearsEpic" in answer)) return answer;
		settled = answer;
	}
	return {
		fields: {
			...(projectId !== undefined && { project_id: projectId }),
			...(phaseId !== undefined && { phase_id: phaseId }),
			...(settled.clearsEpic && { epic_id: null }),
		},
		leftProject: settled.leftProject,
		moves: settled.moves,
	};
}
