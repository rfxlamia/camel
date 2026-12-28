import type { SprintBurndown } from "./trackerSprintApi";

/** Rows the daily list shows before the rest moves into "View all". */
export const MAX_ROWS = 5;

/** Days `from` to `to`, by index; one day when they are equal. */
export type WorkloadRow = { from: number; to: number };

const scopeChanges = [
	"added",
	"removed",
	"canceled",
	"reopened",
	"reestimated",
] as const;

/**
 * The pace of a day that changed nothing but its completions, or null when
 * the day moved the scope or the count of Tasks not fully estimated.
 */
function pace(data: SprintBurndown, index: number): string | null {
	const { days, start, unit } = data;
	const day = days[index];
	const current = (unit === "time" && day.minutes) || day.tasks;
	const quiet = scopeChanges.every((key) => !current[key] && !day.tasks[key]);
	const before = days[index - 1]?.unestimated ?? start.unestimated;
	if (!quiet || before !== day.unestimated) return null;
	return `${current.completed}/${day.tasks.completed}`;
}

/** Runs of days at the same steady pace become one row; the rest stay single. */
export function workloadRows(data: SprintBurndown): WorkloadRow[] {
	const rows: WorkloadRow[] = [];
	let runPace: string | null = null;
	for (let i = 0; i < data.days.length; i++) {
		const next = pace(data, i);
		const last = rows.at(-1);
		if (next !== null && next === runPace && last) last.to = i;
		else rows.push({ from: i, to: i });
		runPace = next;
	}
	return rows;
}

/** The latest rows, oldest first, so today stays in view. */
export const visibleRows = (rows: WorkloadRow[]) => rows.slice(-MAX_ROWS);
