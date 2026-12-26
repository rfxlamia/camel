import {
	type ColumnStatusInput,
	type ColumnStatusSlot,
	firstColumnForSlot,
	mapColumnSlots,
} from "./column-status-map.js";

/**
 * Resolve the destination column when a board card's status slot changes from
 * Tracker or My Work (#284).
 *
 * A card already in a column whose effective slot matches stays put; otherwise
 * the first matching column by (position, id) is used. Returns null when the
 * card should stay in its current column (canceled slot) and "unmappable" when
 * no column on the board has the requested slot.
 */
export function resolveColumnForStatusChange(
	currentColumnId: number,
	targetSlot: ColumnStatusSlot | "canceled",
	columns: readonly ColumnStatusInput[],
): number | null | "unmappable" {
	if (targetSlot === "canceled") {
		return null;
	}
	if (mapColumnSlots(columns).get(currentColumnId) === targetSlot) {
		return currentColumnId;
	}
	return firstColumnForSlot(columns, targetSlot) ?? "unmappable";
}

export type ColumnChoice =
	| { kind: "column"; columnId: number }
	/** Canceled: the card stays where it is. */
	| { kind: "keep" }
	| { kind: "unmappable" }
	/** The named column does not have the status. */
	| { kind: "mismatch" }
	/** Several columns fit, and the member is asked which one (#472, R8). */
	| { kind: "choice"; columnIds: number[] };

/**
 * The column of a status change among the columns of the card's workflow.
 * `ask` is for a member's change; automatic ones take the first column.
 */
export function chooseColumnForStatusChange(input: {
	currentColumnId: number;
	targetSlot: ColumnStatusSlot | "canceled";
	columns: readonly ColumnStatusInput[];
	/** The member's answer. */
	columnId?: number;
	ask?: boolean;
}): ColumnChoice {
	const { currentColumnId, targetSlot, columns, columnId, ask } = input;
	const slots = mapColumnSlots(columns);
	if (columnId !== undefined) {
		return slots.get(columnId) === targetSlot
			? { kind: "column", columnId }
			: { kind: "mismatch" };
	}
	const resolved = resolveColumnForStatusChange(
		currentColumnId,
		targetSlot,
		columns,
	);
	if (resolved === null) return { kind: "keep" };
	if (resolved === "unmappable") return { kind: "unmappable" };
	if (ask && resolved !== currentColumnId) {
		const fitting = [...columns]
			.filter((column) => slots.get(column.id) === targetSlot)
			.sort((a, b) => a.position - b.position || a.id - b.id);
		if (fitting.length > 1) {
			return { kind: "choice", columnIds: fitting.map((column) => column.id) };
		}
	}
	return { kind: "column", columnId: resolved };
}
