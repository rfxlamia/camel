import type { EstimateFigures } from "../../lib/work-item-estimates.js";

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

/** Every calendar day from the first to the last, both included. */
export function calendarDays(first: string, last: string): string[] {
	const start = dayNumber(first);
	return Array.from(
		{ length: Math.max(0, dayNumber(last) - start + 1) },
		(_, i) => new Date((start + i) * 86_400_000).toISOString().slice(0, 10),
	);
}

/** Ended on a day before its planned end date (#413). */
export const endedEarly = (endedDay: string, endDate: string) =>
	endedDay < endDate;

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

/** The known time of these estimates, and how many lack some. */
export function totalEstimates(
	estimates: readonly EstimateFigures[],
): EstimateFigures {
	const known = estimates.flatMap(({ minutes }) => minutes ?? []);
	return {
		minutes: known.length > 0 ? known.reduce((a, b) => a + b, 0) : null,
		missing: estimates.filter(({ missing }) => missing > 0).length,
	};
}

export type EffortProgress = {
	doneMinutes: number;
	/** Null when no eligible Task has a known time. */
	totalMinutes: number | null;
	/** Eligible Tasks that are not fully estimated. */
	missing: number;
	/** Null unless the total is above zero. */
	percent: number | null;
};

/** Estimated time of completed Tasks over that of all eligible ones. */
export function effortProgress(
	tasks: readonly {
		category: string | null;
		estimate?: EstimateFigures;
	}[],
): EffortProgress {
	const eligible = tasks.filter(({ category }) => category !== "canceled");
	// One that was not read is unknown, not fully estimated.
	const figures = (rows: typeof eligible) =>
		totalEstimates(
			rows.map(({ estimate }) => estimate ?? { minutes: null, missing: 1 }),
		);
	const all = figures(eligible);
	const done =
		figures(eligible.filter(({ category }) => category === "completed"))
			.minutes ?? 0;
	return {
		doneMinutes: done,
		totalMinutes: all.minutes,
		missing: all.missing,
		percent: all.minutes ? percentOf(done, all.minutes) : null,
	};
}

export type SprintHealth = {
	state: "on_track" | "at_risk" | "off_track" | "insufficient_data";
	timePercent: number;
	/** Time passed minus Tasks completed, in points; null without Tasks. */
	gap: number | null;
	openTasks: number;
	/** Names of the people whose planned effort is above capacity. */
	overloaded: string[];
};

/** The worst state that matches, by the product owner's thresholds (#411). */
export function sprintHealth({
	days,
	progress,
	overloaded,
}: {
	days: SprintDays;
	progress: TaskProgress;
	overloaded: string[];
}): SprintHealth {
	const timePercent = percentOf(days.elapsed, days.total);
	const gap = progress.percent === null ? null : timePercent - progress.percent;
	const openTasks = progress.eligible - progress.completed;
	const state = (): SprintHealth["state"] => {
		if (gap === null) return "insufficient_data";
		if (gap > 25 || (days.overdueBy > 0 && openTasks > 0)) return "off_track";
		return gap > 10 || overloaded.length > 0 ? "at_risk" : "on_track";
	};
	return { state: state(), timePercent, gap, openTasks, overloaded };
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
