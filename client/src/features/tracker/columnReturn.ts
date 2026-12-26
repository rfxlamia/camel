// The member's choices of where the cards of a project's own columns go (#472).
import type { ColumnReturn, ColumnReturnChoices } from "./projectDeletion";

export type ChosenColumns = Record<number, number>;

/** The columns that the preview suggests. */
export const presetOf = ({ columns }: ColumnReturn): ChosenColumns =>
	Object.fromEntries(
		(columns?.rows ?? []).flatMap(({ from, suggested }) =>
			suggested === null ? [] : [[from.id, suggested]],
		),
	);

/** What to send, or null while a column has no answer. */
export function movesOf(
	{ columns }: ColumnReturn,
	chosen: ChosenColumns,
): ColumnReturnChoices["moveColumns"] | null {
	const rows = columns?.rows ?? [];
	if (rows.some(({ from }) => !chosen[from.id])) return null;
	return rows.map(({ from }) => ({ from: from.id, to: chosen[from.id]! }));
}
