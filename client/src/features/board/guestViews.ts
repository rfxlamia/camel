// #472 (AC9): the cards of customized projects in the List and the Timeline of
// the workspace Board, each under its real column.
import { useMemo } from "react";
import type { useShowToast } from "../../shared/ToastContext";
import type { Card, Column } from "../../types";
import { filterColumnCards } from "./boardCardFilters";
import type { BoardContextValue } from "./boardContextDefinition";
import type { GuestColumn } from "./boardTypes";
import { columnsOfTasks } from "./columnTasks";
import { moveGuest } from "./guestDrop";

// Past every workspace column, so that sorting by position keeps them last.
const AFTER_WORKSPACE_COLUMNS = 1e12;

function toColumn(
	{ id, title, position, isDone, statusRole, color, projectId }: GuestColumn,
	cards: Card[] = [],
): Column {
	return {
		id,
		title,
		position,
		isDone,
		statusRole,
		color: color ?? null,
		projectId,
		cards,
		wipLimit: null,
		policy: "",
		isSignable: false,
		signableAssigneeId: null,
	};
}

/** The own columns that hold a guest, in the order the Board shows the guests. */
export function realColumns(
	guestColumns: readonly GuestColumn[],
	guests: readonly Card[],
): Column[] {
	const own = new Map(guestColumns.map((column) => [column.id, column]));
	const cards = new Map<GuestColumn, Card[]>();
	for (const card of guests) {
		const column = own.get(card.columnId);
		if (column) cards.set(column, [...(cards.get(column) ?? []), card]);
	}
	return [...cards].map(([column, held], order) => ({
		...toColumn(column, held),
		position: AFTER_WORKSPACE_COLUMNS + order,
	}));
}

/** What the Timeline draws; `guests` are those the Board's scope keeps. */
export function useViewColumns(
	columns: Column[] | null,
	guestColumns: readonly GuestColumn[] | undefined,
	guests: readonly Card[],
	cardFilter: Parameters<typeof filterColumnCards>[1],
) {
	return useMemo(
		() =>
			columns
				? filterColumnCards(
						columnsOfTasks([
							...columns,
							...realColumns(guestColumns ?? [], guests),
						]),
						cardFilter,
					)
				: columns,
		[columns, guestColumns, guests, cardFilter],
	);
}

export type ListPlacement = {
	card: Card;
	column: Column;
	/** For a guest: the columns of its own workflow, and how it moves there. */
	columns?: Column[];
	onColumnChange?: (card: Card, toColumnId: number) => void;
};

/** Where the List's rows stand, and the columns it groups them by. */
export function useGuestList({
	board,
	columns,
	workspaceId,
	showToast,
}: {
	board: Partial<
		Pick<
			BoardContextValue,
			"guests" | "guestColumns" | "refresh" | "cancelScheduledRefresh"
		>
	>;
	columns: readonly Column[];
	workspaceId: number;
	showToast: ReturnType<typeof useShowToast>;
}) {
	const { guests = [], guestColumns = [] } = board;
	const placements = new Map<number, ListPlacement>(
		columns.flatMap((column) =>
			column.cards.map((card) => [card.id, { card, column }] as const),
		),
	);
	const move = (card: Card, toColumnId: number) =>
		void moveGuest({
			card,
			toColumnId,
			guests,
			workspaceId,
			showToast,
			beforeMove: () => board.cancelScheduledRefresh?.(),
			refresh: async () => {
				await board.refresh?.();
			},
		});
	for (const card of guests) {
		const real = guestColumns.find((column) => column.id === card.columnId);
		if (!real) continue;
		placements.set(card.id, {
			card,
			column: toColumn(real),
			columns: guestColumns
				.filter((column) => column.projectId === real.projectId)
				.map((column) => toColumn(column)),
			onColumnChange: move,
		});
	}
	return {
		placements,
		groupColumns: [...columns, ...realColumns(guestColumns, guests)],
	};
}
