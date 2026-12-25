/**
 * How far a sprint is (#411), pure. #413 reuses this. Dates are "YYYY-MM-DD"
 * calendar days of the workspace's time zone, counted in UTC so that no zone
 * can shift them.
 */

export type SprintDays = {
	total: number;
	/** Days that are over, at most the total. */
	elapsed: number;
	/** From today, or a later start, to the end date; 0 when overdue. */
	remaining: number;
	/** Days past the end date. */
	overdueBy: number;
};

const dayNumber = (date: string) =>
	Date.parse(`${date}T00:00:00Z`) / 86_400_000;

export function sprintDays(
	startDate: string,
	endDate: string,
	today: string,
): SprintDays {
	const start = dayNumber(startDate);
	const end = dayNumber(endDate);
	const now = dayNumber(today);
	const total = end - start + 1;
	return {
		total,
		elapsed: Math.min(total, Math.max(0, now - start)),
		remaining: Math.max(0, end - Math.max(now, start) + 1),
		overdueBy: Math.max(0, now - end),
	};
}

/** A whole percentage, rounded down, so 100 means all of it. */
export const percentOf = (part: number, whole: number) =>
	Math.floor((part * 100) / whole);

export type TaskProgress = {
	eligible: number;
	completed: number;
	percent: number | null;
};

export type Commitment = {
	/** Tasks in the sprint when it started. */
	committed: number;
	/** Of those, still in the sprint and in this state, or no longer in it. */
	completed: number;
	canceled: number;
	removed: number;
	/** In the sprint now without having been committed. */
	added: number;
};

/** The current scope against what the sprint committed to at its start. */
export function commitment(
	committedIds: readonly number[],
	tasks: readonly { id: number; category: string | null }[],
): Commitment {
	const committed = new Set(committedIds);
	const kept = tasks.filter(({ id }) => committed.has(id));
	const count = (wanted: string) =>
		kept.filter(({ category }) => category === wanted).length;
	return {
		committed: committed.size,
		completed: count("completed"),
		canceled: count("canceled"),
		removed: committed.size - kept.length,
		added: tasks.length - kept.length,
	};
}

/** Completed over not canceled, by status category as a sprint's history. */
export function taskProgress(
	tasks: readonly { category: string | null }[],
): TaskProgress {
	const eligible = tasks.filter(({ category }) => category !== "canceled");
	const completed = eligible.filter(
		({ category }) => category === "completed",
	).length;
	return {
		eligible: eligible.length,
		completed,
		percent: eligible.length > 0 ? percentOf(completed, eligible.length) : null,
	};
}
