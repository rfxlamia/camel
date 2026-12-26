// #472 (R9): where the workspace Board shows the cards of customized projects:
// in the first workspace column of their category, which they are not part of.
import type { Card, Column } from "../../types";
import type { GuestColumn } from "./boardTypes";

export type Guest = { card: Card; columnTitle: string };

export const STATUS = {
	backlog: "Backlog",
	todo: "To Do",
	in_progress: "In Progress",
	done: "Done",
} as const;

/** A card of the Board, in a column or among the guests. */
export function findCard(
	columns: readonly Column[] | null,
	guests: readonly Card[] | undefined,
	id: number,
): Card | undefined {
	return (
		columns?.flatMap((column) => column.cards).find((c) => c.id === id) ??
		guests?.find((c) => c.id === id)
	);
}

export const categoryOf = (column: Pick<Column, "isDone" | "statusRole">) =>
	column.isDone ? "done" : column.statusRole;

/**
 * The guests of each workspace column by its id, and a group per status that no
 * workspace column has. `guests` keep their order.
 */
export function placeGuests(
	columns: readonly Column[],
	guestColumns: readonly GuestColumn[],
	guests: readonly Card[],
) {
	const own = new Map(guestColumns.map((column) => [column.id, column]));
	const first = new Map<string, number>();
	for (const column of [...columns].sort(
		(a, b) => a.position - b.position || a.id - b.id,
	)) {
		const category = categoryOf(column);
		if (!first.has(category)) first.set(category, column.id);
	}
	const byColumn = new Map<number, Guest[]>();
	const groups = new Map<keyof typeof STATUS, Guest[]>();
	for (const card of guests) {
		const real = own.get(card.columnId);
		if (!real) continue;
		const category = categoryOf(real);
		const guest = { card, columnTitle: real.title };
		const target = first.get(category);
		if (target === undefined) {
			groups.set(category, [...(groups.get(category) ?? []), guest]);
		} else {
			byColumn.set(target, [...(byColumn.get(target) ?? []), guest]);
		}
	}
	return {
		byColumn,
		groups: (Object.keys(STATUS) as (keyof typeof STATUS)[]).flatMap(
			(category) => {
				const list = groups.get(category);
				return list ? [{ status: STATUS[category], guests: list }] : [];
			},
		),
	};
}
