// Where a moved card lands among the other cards of its target column.
import {
	neighborsAt,
	positionBetween,
	rebalance,
} from "../../core/position.js";
import type { DBTransaction } from "../../db/kysely.js";
import { batchUpdateCardPositions } from "./card-positions.js";

export type MoveSibling = {
	id: number;
	position: number;
	item_type: string;
	/** Work of an archived project (#564): on no Board and in no WIP limit. */
	archived: boolean;
};

/** The Tasks that a WIP limit counts. */
export const countedTasks = (siblings: readonly MoveSibling[]) =>
	siblings.filter((card) => card.item_type === "task" && !card.archived).length;

/**
 * `index` counts the cards that `shows` accepts, and the card goes right before
 * the one at that index, so hidden cards keep their place and never share a
 * position with it.
 */
function fullIndex(
	siblings: readonly MoveSibling[],
	index: number,
	shows: (card: MoveSibling) => boolean,
): number {
	const next = siblings.filter(shows)[index];
	return next ? siblings.indexOf(next) : siblings.length;
}

/**
 * `siblings` are all other live cards of the column in order, row-locked.
 * `order` is the column with the moved card in it, at the positions now stored.
 */
export async function placeMovedCard(
	trx: DBTransaction,
	input: {
		workspaceId: number;
		columnId: number;
		siblings: readonly MoveSibling[];
		moving: Omit<MoveSibling, "position">;
		index: number;
		/** Whether `index` counts this card: every one that the Board shows. */
		shows: (card: MoveSibling) => boolean;
	},
): Promise<{ position: number; rebalanced: boolean; order: MoveSibling[] }> {
	const { siblings } = input;
	const index = fullIndex(siblings, input.index, input.shows);
	const positionIn = (positions: number[]) => {
		const { before, after } = neighborsAt(positions, index);
		return positionBetween(before, after);
	};
	const placed = (
		others: readonly MoveSibling[],
		position: number,
		rebalanced: boolean,
	) => {
		const order = [...others];
		order.splice(index, 0, { ...input.moving, position });
		return { position, rebalanced, order };
	};
	try {
		const position = positionIn(siblings.map((card) => Number(card.position)));
		return placed(siblings, position, false);
	} catch {
		const fresh = rebalance(siblings.length);
		await batchUpdateCardPositions(
			trx,
			input.workspaceId,
			input.columnId,
			siblings.map((card, i) => ({ id: card.id, position: fresh[i] })),
		);
		const respaced = siblings.map((card, i) => ({
			...card,
			position: fresh[i],
		}));
		return placed(respaced, positionIn(fresh), true);
	}
}
