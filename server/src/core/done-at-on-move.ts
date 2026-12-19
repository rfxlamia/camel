import { type RawBuilder, sql } from "kysely";

/** SQL value for cards.done_at when a card moves between columns. */
export function doneAtOnMove(
	targetIsDone: boolean,
	sourceIsDone: boolean,
): RawBuilder<Date | null> | null {
	if (!targetIsDone) return null;
	if (sourceIsDone) return sql<Date | null>`done_at`;
	return sql<Date | null>`now()`;
}

export function sourceIsDoneForMove(input: {
	isSameColumn: boolean;
	targetIsDone: boolean;
	sourceColumnId: number;
	siblingColumns: ReadonlyArray<{ id: number; is_done: boolean }>;
}): boolean | "missing" {
	if (input.isSameColumn) return input.targetIsDone;
	const source = input.siblingColumns.find(
		(column) => column.id === input.sourceColumnId,
	);
	if (!source) return "missing";
	return source.is_done;
}
