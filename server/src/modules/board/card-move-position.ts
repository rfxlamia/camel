// Where a moved card lands among the other cards of its target column.
import {
	neighborsAt,
	positionBetween,
	rebalance,
} from "../../core/position.js";
import type { DBTransaction } from "../../db/kysely.js";
import { batchUpdateCardPositions } from "./card-positions.js";

export type MoveSibling = { id: number; position: number; item_type: string };

/**
 * `index` counts the cards the Board shows. Without Subtasks (#476) it counts
 * Tasks, and the card goes right before the Task at that index, so hidden
 * Subtasks keep their place and never share a position with it.
 */
function fullIndex(
	siblings: readonly MoveSibling[],
	index: number,
	withSubtasks: boolean,
): number {
	if (withSubtasks) return index;
	const next = siblings.filter((card) => card.item_type === "task")[index];
	return next ? siblings.indexOf(next) : siblings.length;
}

/** `siblings` are all other live cards of the column in order, row-locked. */
export async function placeMovedCard(
	trx: DBTransaction,
	input: {
		workspaceId: number;
		columnId: number;
		siblings: readonly MoveSibling[];
		index: number;
		withSubtasks: boolean;
	},
): Promise<{ position: number; rebalanced: boolean }> {
	const { siblings } = input;
	const index = fullIndex(siblings, input.index, input.withSubtasks);
	const positionIn = (positions: number[]) => {
		const { before, after } = neighborsAt(positions, index);
		return positionBetween(before, after);
	};
	try {
		return {
			position: positionIn(siblings.map((card) => Number(card.position))),
			rebalanced: false,
		};
	} catch {
		const fresh = rebalance(siblings.length);
		await batchUpdateCardPositions(
			trx,
			input.workspaceId,
			input.columnId,
			siblings.map((card, i) => ({ id: card.id, position: fresh[i] })),
		);
		return { position: positionIn(fresh), rebalanced: true };
	}
}
