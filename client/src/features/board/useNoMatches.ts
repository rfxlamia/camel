import { useMemo } from "react";
import type { Card, Column, WorkItem } from "../../types";
import { columnTasks } from "./columnTasks";

/**
 * Whether the filter hides every card there is. An empty Board is not a
 * "no match": it needs at least one card.
 */
export function useNoMatches({
	columns,
	cardFilter,
	scope,
	unplaced,
	visibleUnplaced,
	guests,
	boardViewMode,
}: {
	columns: Column[] | null;
	cardFilter?: (card: Card) => boolean;
	scope?: (card: Card) => boolean;
	unplaced: readonly WorkItem[];
	visibleUnplaced: readonly WorkItem[];
	/** Cards of customized projects that the Board and Timeline show (#472). */
	guests: readonly Card[];
	boardViewMode: string;
}) {
	return useMemo(() => {
		if (!cardFilter || !columns) return false;
		const placed = [...columns.flatMap((column) => column.cards), ...guests];
		const all =
			boardViewMode === "board" ? placed : columnTasks({ cards: placed });
		const cards = scope ? all.filter(scope) : all;
		return (
			cards.length + unplaced.length > 0 &&
			!cards.some(cardFilter) &&
			visibleUnplaced.length === 0
		);
	}, [
		columns,
		cardFilter,
		scope,
		unplaced,
		visibleUnplaced,
		guests,
		boardViewMode,
	]);
}
