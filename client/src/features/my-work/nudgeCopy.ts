/** Due-date pressure on the signed-in person's open work (GET /my-work/count). */
export interface MyWorkNudge {
	overdue: number;
	/** Due from today through six days ahead, in each workspace's timezone. */
	dueSoon: number;
	/** Earliest and latest due-soon date as YYYY-MM-DD, null when none. */
	firstDue: string | null;
	lastDue: string | null;
}

const WEEKDAYS = [
	"Sunday",
	"Monday",
	"Tuesday",
	"Wednesday",
	"Thursday",
	"Friday",
	"Saturday",
];

const tasks = (n: number) => `${n} ${n === 1 ? "task" : "tasks"}`;

/** YYYY-MM-DD in the browser's own timezone. */
export function localDateKey(date = new Date()): string {
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function dayName(date: string, today: string): string {
	if (date === today) return "today";
	return WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()] ?? date;
}

/**
 * One line for the sidebar nudge card, or null when there is nothing to say.
 * Past-due work leads; otherwise the week's due dates; otherwise reassurance.
 */
export function nudgeCopy(
	count: number | null,
	nudge: MyWorkNudge | null,
	today: string,
): string | null {
	if (!count || !nudge) return null;
	if (nudge.overdue > 0)
		return `${tasks(nudge.overdue)} ${nudge.overdue === 1 ? "is" : "are"} past due. Pick one to clear first.`;
	if (nudge.dueSoon > 0 && nudge.lastDue) {
		const by = nudge.firstDue === nudge.lastDue ? "" : "by ";
		return `${tasks(nudge.dueSoon)} due ${by}${dayName(nudge.lastDue, today)}. You're on track.`;
	}
	return "Nothing due this week. Nice and clear.";
}
