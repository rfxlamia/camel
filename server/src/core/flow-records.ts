// #555: one record per card from its row and its recorded periods, so that
// nothing counts twice.
import type { Absence, CardTimestamps } from "./metrics.js";

/** A board Task's row, or one period from `card_flow_absences`. */
export interface FlowRow {
	card_id: number;
	period: boolean;
	created_at: Date;
	started_at: Date | null;
	done_at: Date | null;
	/** `deleted_at` on a card row. */
	left_at: Date | null;
	returned_at: Date | null;
	reopened: boolean;
}

const inside = (at: Date, absences: Absence[]) =>
	absences.some((a) => at > a.from && (a.to === null || at < a.to));

const toAbsence = (row: FlowRow, from: Date): Absence => ({
	from,
	to: row.returned_at,
	state: { startedAt: row.started_at, doneAt: row.done_at },
});

function toRecord(rows: FlowRow[]): CardTimestamps {
	const card = rows.find((row) => !row.period);
	const periods = rows.filter((row) => row.period);
	const absences = periods.map((row) => toAbsence(row, row.left_at as Date));
	// Deleted with no open period: deleted before periods were recorded.
	if (card?.left_at && !absences.some((a) => a.to === null)) {
		absences.push(toAbsence({ ...card, returned_at: null }, card.left_at));
	}

	// The row decides while it counts, unless it was completed while it did not.
	const live = card && !card.left_at ? card : null;
	const ownCompletion = live?.done_at && !inside(live.done_at, absences);
	// Otherwise the latest recorded completion that still applies.
	const recorded = ownCompletion
		? undefined
		: [...periods, ...(card?.left_at ? [card] : [])]
				.filter(
					(row) =>
						!row.reopened && row.done_at && !inside(row.done_at, absences),
				)
				.sort((a, b) => Number(a.done_at) - Number(b.done_at))
				.at(-1);
	const source = recorded ?? live ?? rows[0];
	return {
		createdAt: source.created_at,
		startedAt: source.started_at,
		doneAt: ownCompletion || recorded ? source.done_at : null,
		absences,
		live: live ? { startedAt: live.started_at, doneAt: live.done_at } : null,
	};
}

export function toFlowRecords(rows: FlowRow[]): CardTimestamps[] {
	const byCard = new Map<number, FlowRow[]>();
	for (const row of rows) {
		const group = byCard.get(row.card_id);
		if (group) group.push(row);
		else byCard.set(row.card_id, [row]);
	}
	return [...byCard.values()].map(toRecord);
}
