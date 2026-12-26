import type { Column } from "../../types";

export const cardKeyboardDragCodes = {
	start: ["Space"],
	end: ["Space"],
	cancel: ["Escape"],
};

/** The droppable of the Board's Unplaced group (#480). */
/** Droppable ids of the groups of guest cards that take no drop (#472). */
export const STATUS_GROUP_PREFIX = "status-group-";

export const UNPLACED_DROP_ID = "unplaced";

export function cardIdFrom(dndId: string | number): number | null {
	const s = String(dndId);
	return s.startsWith("card-") ? Number(s.slice(5)) : null;
}

export function columnIdFrom(dndId: string | number): number | null {
	const s = String(dndId);
	return s.startsWith("col-") ? Number(s.slice(4)) : null;
}

export function findColumnOfCard(
	columns: Column[],
	cardId: number,
): Column | undefined {
	return columns.find((col) => col.cards.some((c) => c.id === cardId));
}
