/**
 * Flow metrics — the measurable outcomes kanban is meant to improve:
 * lead time, cycle time, and throughput.
 */

export interface CardTimestamps {
	createdAt: Date;
	/** First time the card left the backlog (work started). */
	startedAt: Date | null;
	/** Time the card entered a done column. */
	doneAt: Date | null;
	/** Periods in which the card did not count; `to` null while it still does not. */
	absences?: Absence[];
}

export interface Absence {
	from: Date;
	to: Date | null;
}

/** Deleted or no longer a board Task: it is in no current figure. */
function isGone(card: CardTimestamps): boolean {
	return card.absences?.some((a) => a.to === null) ?? false;
}

/**
 * When the card was completed as a Task. A completion stays after the card is
 * deleted; one made while it did not count is not a Task's completion (#555).
 */
export function completionOf(card: CardTimestamps): Date | null {
	const { doneAt } = card;
	if (doneAt === null) return null;
	const inside = card.absences?.some(
		(a) => doneAt > a.from && (a.to === null || doneAt < a.to),
	);
	return inside ? null : doneAt;
}

function completed(cards: CardTimestamps[]) {
	return cards.flatMap((card) => {
		const doneAt = completionOf(card);
		return doneAt ? [{ ...card, doneAt }] : [];
	});
}

function leadTime(card: CardTimestamps & { doneAt: Date }): number {
	return card.doneAt.getTime() - card.createdAt.getTime();
}

function cycleTimes(cards: (CardTimestamps & { doneAt: Date })[]): number[] {
	return cards.flatMap((c) =>
		c.startedAt ? [c.doneAt.getTime() - c.startedAt.getTime()] : [],
	);
}

export interface FlowMetrics {
	/** Cards completed within the window. */
	throughput: number;
	/** Average ms from creation to done; null when no cards are done. */
	avgLeadTimeMs: number | null;
	/** Average ms from work started to done; null when not measurable. */
	avgCycleTimeMs: number | null;
	/** Cards currently in progress (started but not done). */
	wipCount: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function computeFlowMetrics(
	cards: CardTimestamps[],
	options: { windowDays?: number; now?: Date } = {},
): FlowMetrics {
	const now = options.now ?? new Date();
	const windowStart =
		options.windowDays !== undefined
			? new Date(now.getTime() - options.windowDays * DAY_MS)
			: null;

	// No upper bound on doneAt: DB and app clocks may differ by a few ms,
	// and a card with done_at set is done regardless.
	const doneInWindow = completed(cards).filter(
		(c) => windowStart === null || c.doneAt >= windowStart,
	);

	return {
		throughput: doneInWindow.length,
		avgLeadTimeMs: average(doneInWindow.map(leadTime)),
		avgCycleTimeMs: average(cycleTimes(doneInWindow)),
		wipCount: cards.filter(
			(c) => !isGone(c) && c.startedAt !== null && c.doneAt === null,
		).length,
	};
}

function average(values: number[]): number | null {
	if (values.length === 0) return null;
	return values.reduce((sum, v) => sum + v, 0) / values.length;
}

export interface MetricsHistoryBucket {
	/** Start of the 7-day bucket (ISO timestamp). */
	weekStart: string;
	/** Cards completed within the bucket. */
	throughput: number;
	/** Average ms from creation to done for cards done in the bucket. */
	avgLeadTimeMs: number | null;
	/** Average ms from started to done for cards done in the bucket. */
	avgCycleTimeMs: number | null;
	/** Cards in progress (started, not done) at the end of the bucket. */
	wipCount: number;
}

const WEEK_MS = 7 * DAY_MS;

/**
 * Weekly flow-metric trends derived from card timestamps. Buckets are
 * 7-day windows aligned so the most recent bucket ends at `now`.
 */
export function computeMetricsHistory(
	cards: CardTimestamps[],
	options: { weeks?: number; now?: Date } = {},
): MetricsHistoryBucket[] {
	const now = options.now ?? new Date();
	const weeks = options.weeks ?? 8;

	const buckets: MetricsHistoryBucket[] = [];
	for (let i = weeks - 1; i >= 0; i--) {
		const end = new Date(now.getTime() - i * WEEK_MS);
		const start = new Date(end.getTime() - WEEK_MS);

		const doneInBucket = completed(cards).filter(
			(c) => c.doneAt >= start && c.doneAt < end,
		);
		// The newest bucket ends now and shows live cards only. No clock
		// comparison there, for the same reason as above.
		const presentAtEnd = (c: CardTimestamps) =>
			i === 0
				? !isGone(c)
				: !c.absences?.some(
						(a) => a.from <= end && (a.to === null || end < a.to),
					);

		buckets.push({
			weekStart: start.toISOString(),
			throughput: doneInBucket.length,
			avgLeadTimeMs: average(doneInBucket.map(leadTime)),
			avgCycleTimeMs: average(cycleTimes(doneInBucket)),
			wipCount: cards.filter(
				(c) =>
					presentAtEnd(c) &&
					c.startedAt !== null &&
					c.startedAt < end &&
					(c.doneAt === null || c.doneAt >= end),
			).length,
		});
	}
	return buckets;
}

/** Format a duration in ms as a human-friendly string, e.g. "2.5d" or "3h". */
export function formatDuration(ms: number): string {
	if (ms < 60 * 60 * 1000) {
		return `${Math.max(1, Math.round(ms / (60 * 1000)))}m`;
	}
	if (ms < DAY_MS) {
		return `${(ms / (60 * 60 * 1000)).toFixed(1).replace(/\.0$/, "")}h`;
	}
	return `${(ms / DAY_MS).toFixed(1).replace(/\.0$/, "")}d`;
}
