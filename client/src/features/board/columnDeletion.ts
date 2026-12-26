// #472 (R5): what a column deletion shows and sends. The server's preview is in
// server/src/modules/board/column-deletion-preview.ts.

export type DeletionCard = {
	id: number;
	key: string | null;
	title: string;
	type: "task" | "subtask";
	canceled: boolean;
	holdsSubtasks: boolean;
	/** Work of an archived project (#564), which the Board hides. */
	archived?: boolean;
};

export type DeletionDestination = {
	id: number;
	title: string;
	status: string;
	isDone: boolean;
};

export type ColumnDeletionPreview = {
	token: string;
	column: { id: number; title: string; status: string };
	cards: DeletionCard[];
	destinations: DeletionDestination[];
};

export type DeletionConfirmation = {
	token: string;
	moveCardIds: number[];
	toColumnId?: number;
};

export type DeleteColumn = (
	id: number,
	confirmation?: DeletionConfirmation,
) => Promise<void>;

/** Why the card cannot be deleted with the column, else null. */
export function mustMove(card: DeletionCard): string | null {
	const why = card.holdsSubtasks
		? "It has Subtasks"
		: card.archived
			? "Its project is archived"
			: null;
	return why && `${why}, so it cannot be deleted here. Check it to move it.`;
}

/** The member's choices, limited to what the preview still holds. */
export function choicesIn(
	preview: ColumnDeletionPreview,
	checked: ReadonlySet<number>,
	toColumnId: number | null,
) {
	const move = preview.cards.filter((card) => checked.has(card.id));
	const destination = preview.destinations.find(({ id }) => id === toColumnId);
	const ready =
		preview.cards.every(
			(card) => checked.has(card.id) || mustMove(card) === null,
		) &&
		(move.length === 0 || destination !== undefined);
	return { move, destination: move.length ? destination : undefined, ready };
}

const cards = (count: number) => `${count} card${count === 1 ? "" : "s"}`;

/** Another category changes the status of the cards that move (R0). */
export function statusChange(
	preview: ColumnDeletionPreview,
	move: readonly DeletionCard[],
	destination: DeletionDestination | undefined,
): string | null {
	const from = preview.column.status;
	if (!destination || destination.status === from) return null;
	const changing = move.filter((card) => !card.canceled).length;
	if (changing === 0) return null;
	const canceled =
		changing < move.length ? " Canceled cards stay canceled." : "";
	return `${cards(changing)} ${changing === 1 ? "changes" : "change"} status from ${from} to ${destination.status}.${canceled}`;
}

export function deletionResult(
	preview: ColumnDeletionPreview,
	move: readonly DeletionCard[],
	destination: DeletionDestination | undefined,
): string[] {
	const deleted = preview.cards.length - move.length;
	const one = (count: number, single: string, many: string) =>
		count === 1 ? single : many;
	return [
		...(destination
			? [
					`${cards(move.length)} ${one(move.length, "moves", "move")} to "${destination.title}".`,
				]
			: []),
		...(deleted
			? [
					`${cards(deleted)} ${one(deleted, "is", "are")} deleted, with ${one(deleted, "its", "their")} attachments.`,
				]
			: []),
		`The column "${preview.column.title}" is deleted.`,
	];
}
