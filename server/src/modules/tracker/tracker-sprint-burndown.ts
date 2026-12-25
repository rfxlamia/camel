// #413: what remained in a sprint, day by day, replayed from its log. Pure; the
// rules are in docs/pocket/spec/2026-12-25-sprint-trends/sprint-trends.md.
import type { EstimateFigures } from "../../lib/work-item-estimates.js";
import {
	rowEstimate,
	type SprintEventKind,
} from "./tracker-sprint-outcomes.js";
import { calendarDays } from "./tracker-sprint-progress.js";

export type BurndownRow = {
	cardId: number;
	kind: SprintEventKind;
	/** "YYYY-MM-DD" of the row in the sprint's time zone. */
	day: string;
	minutes: number | null;
	missing: number | null;
};

/** What changed on a day; `remaining` is what is open at its end. */
export type Movements = {
	remaining: number;
	added: number;
	removed: number;
	completed: number;
	reopened: number;
	canceled: number;
	reestimated: number;
};

export type BurndownDay = {
	date: string;
	tasks: Movements;
	/** Known minutes; null when the sprint is shown in Tasks. */
	minutes: Movements | null;
	/** Open Tasks that are not fully estimated; null like `minutes`. */
	unestimated: number | null;
};

export type Burndown = {
	/** The scope at the start. */
	start: {
		remaining: number;
		minutes: number | null;
		unestimated: number | null;
	};
	days: BurndownDay[];
};

type State = "out" | "open" | "completed" | "canceled";
type Task = { state: State; estimate: EstimateFigures; closed: boolean };
type Change = Exclude<keyof Movements, "remaining">;

const none = (): Movements => ({
	remaining: 0,
	added: 0,
	removed: 0,
	completed: 0,
	reopened: 0,
	canceled: 0,
	reestimated: 0,
});

/** Which movements take a Task from one state to another (spec table). */
function movementsOf(from: State, to: State): Change[] {
	if (from === to) return [];
	const arrives: Change[] = to === "open" || to === "out" ? [] : [to];
	if (from === "out") return ["added", ...arrives];
	// A canceled Task was not remaining, so taking it out moves nothing.
	if (to === "out") {
		if (from === "canceled") return [];
		return from === "completed" ? ["reopened", "removed"] : ["removed"];
	}
	return from === "open" ? arrives : ["reopened", ...arrives];
}

const STATE_AFTER: Partial<Record<SprintEventKind, State>> = {
	added: "open",
	removed: "out",
	completed: "completed",
	canceled: "canceled",
	reopened: "open",
};

export function burndown(
	rows: readonly BurndownRow[],
	{
		startDay,
		endDay,
		estimated,
	}: { startDay: string; endDay: string; estimated: boolean },
): Burndown {
	const days = calendarDays(startDay, endDay).map((date) => ({
		date,
		tasks: none(),
		minutes: none(),
		unestimated: 0,
	}));
	const tasks = new Map<number, Task>();
	const figures = () => {
		const open = [...tasks.values()].filter((task) => task.state === "open");
		return {
			remaining: open.length,
			minutes: open.reduce((sum, t) => sum + (t.estimate.minutes ?? 0), 0),
			unestimated: open.filter((t) => t.estimate.missing > 0).length,
		};
	};
	const taskOf = (cardId: number) => {
		const task = tasks.get(cardId) ?? {
			state: "out" as State,
			estimate: { minutes: null, missing: 1 },
			closed: false,
		};
		tasks.set(cardId, task);
		return task;
	};
	const move = (task: Task, to: State, index: number) => {
		for (const change of movementsOf(task.state, to)) {
			days[index].tasks[change] += 1;
			days[index].minutes[change] += task.estimate.minutes ?? 0;
		}
		task.state = to;
	};

	for (const row of rows) {
		if (row.kind !== "in_scope") continue;
		const task = taskOf(row.cardId);
		task.state = "open";
		task.estimate = rowEstimate(row)!;
	}
	const start = figures();

	/** The day of the latest row; rows never go back in time. */
	let index = 0;
	/** How far the days have their figures. */
	let filled = 0;
	const fill = (until: number) => {
		const now = figures();
		for (; filled < until; filled++) {
			days[filled].tasks.remaining = now.remaining;
			days[filled].minutes.remaining = now.minutes;
			days[filled].unestimated = now.unestimated;
		}
	};
	const closing: BurndownRow[] = [];
	for (const row of rows) {
		if (row.kind === "in_scope") continue;
		const task = taskOf(row.cardId);
		if (task.closed) continue;
		if (row.kind === "closed" || row.kind === "moved_on") {
			task.closed = true;
			closing.push(row);
			continue;
		}
		while (index < days.length - 1 && days[index].date < row.day) {
			index += 1;
		}
		fill(index);
		const estimate = rowEstimate(row);
		if (row.kind === "estimated" && estimate) {
			if (task.state === "open") {
				days[index].minutes.reestimated +=
					(estimate.minutes ?? 0) - (task.estimate.minutes ?? 0);
			}
			task.estimate = estimate;
			continue;
		}
		if (estimate) task.estimate = estimate;
		const to = STATE_AFTER[row.kind];
		// Only joining puts a Task back into the sprint.
		if (to && (task.state !== "out" || row.kind === "added")) {
			move(task, to, index);
		}
	}
	const last = days.length - 1;
	fill(last);
	// The history's outcome holds where a closing row disagrees with the log.
	for (const { cardId, kind } of closing) {
		const task = taskOf(cardId);
		if (task.state === "out") continue;
		if (kind === "moved_on") move(task, "open", last);
		else if (task.state === "open") move(task, "completed", last);
	}
	fill(days.length);

	return {
		start: estimated
			? start
			: { remaining: start.remaining, minutes: null, unestimated: null },
		days: days.map((day) =>
			estimated ? day : { ...day, minutes: null, unestimated: null },
		),
	};
}
