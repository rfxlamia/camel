// #472 (R9): the workspace Board also shows the cards of customized projects,
// which are in none of its columns.
import type { HumanColumn } from "../../lib/helpers.js";

type OwnColumn = HumanColumn & { project_id: number | null };

/**
 * The cards in own columns of live projects, by project list order, then column
 * and position. `cards` come in position order.
 */
export function orderGuests<
	Card extends { column_id: number | null; project_position: number | null },
>(ownColumns: OwnColumn[], cards: Card[]): Card[] {
	const columns = new Map(ownColumns.map((column) => [column.id, column]));
	const place = (card: Card) => {
		const column = columns.get(card.column_id!)!;
		return [
			card.project_position!,
			column.project_id!,
			column.position,
			column.id,
		];
	};
	return cards
		.filter(
			(card) =>
				columns.has(card.column_id ?? 0) && card.project_position !== null,
		)
		.sort((a, b) => {
			const right = place(b);
			const differs = place(a).map((value, i) => value - right[i]);
			return differs.find((difference) => difference !== 0) ?? 0;
		});
}

/** What a client needs of an own column to place and label a guest card. */
export const guestColumn = (column: OwnColumn) => ({
	id: column.id,
	title: column.title,
	position: column.position,
	projectId: column.project_id!,
	isDone: column.is_done,
	statusRole: column.status_role,
	color: column.color,
});
