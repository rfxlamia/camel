import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type BurndownRow, burndown } from "./tracker-sprint-burndown.js";
import { outcomeOf } from "./tracker-sprint-outcomes.js";

const TASKS = 4;
const DAYS = ["2026-03-02", "2026-03-03", "2026-03-04", "2026-03-05"];

type State = "out" | "open" | "completed" | "canceled";
type Task = { state: State; minutes: number | null };
type Step = {
	task: number;
	choice: number;
	minutes: number | null;
	nextDay: boolean;
};

const minutes = fc.option(fc.integer({ min: 0, max: 500 }));
const step = fc.record({
	task: fc.integer({ min: 0, max: TASKS - 1 }),
	choice: fc.nat(3),
	minutes,
	nextDay: fc.boolean(),
});

/** What the database can log for a Task in this state. */
const KINDS: Record<State, BurndownRow["kind"][]> = {
	out: ["added"],
	open: ["completed", "canceled", "removed", "estimated"],
	completed: ["reopened", "canceled", "removed", "estimated"],
	canceled: ["reopened", "completed", "removed", "estimated"],
};
const AFTER: Partial<Record<BurndownRow["kind"], State>> = {
	added: "open",
	removed: "out",
	completed: "completed",
	canceled: "canceled",
	reopened: "open",
};

/** A running model of the sprint, independent of the replay under test. */
function simulate(start: (number | null)[], steps: Step[]) {
	const tasks: Task[] = Array.from({ length: TASKS }, (_, i) =>
		i < start.length
			? { state: "open", minutes: start[i] }
			: { state: "out", minutes: null },
	);
	const figures = () => {
		const open = tasks.filter((task) => task.state === "open");
		return {
			remaining: open.length,
			minutes: open.reduce((sum, task) => sum + (task.minutes ?? 0), 0),
			unestimated: open.filter((task) => task.minutes === null).length,
		};
	};
	const missingOf = (value: number | null) => (value === null ? 1 : 0);
	const rows: BurndownRow[] = start.map((value, cardId) => ({
		cardId,
		kind: "in_scope",
		day: DAYS[0],
		minutes: value,
		missing: missingOf(value),
	}));
	const first = figures();
	const ends = DAYS.map(() => first);
	let day = 0;
	for (const { task, choice, minutes: value, nextDay } of steps) {
		if (nextDay) day = Math.min(day + 1, DAYS.length - 1);
		const current = tasks[task];
		const kind = KINDS[current.state][choice % KINDS[current.state].length];
		const sets = kind === "added" || kind === "estimated";
		if (sets) current.minutes = value;
		current.state = AFTER[kind] ?? current.state;
		rows.push({
			cardId: task,
			kind,
			day: DAYS[day],
			minutes: sets ? value : null,
			missing: sets ? missingOf(value) : null,
		});
		ends.fill(figures(), day);
	}
	return { rows, tasks, first, ends };
}

describe("burndown properties", () => {
	const history = fc.tuple(
		fc.array(minutes, { maxLength: TASKS }),
		fc.array(step, { maxLength: 30 }),
	);

	it("shows what is open each day, and the movements add up to it", () => {
		fc.assert(
			fc.property(history, ([start, steps]) => {
				const model = simulate(start, steps);
				const result = burndown(model.rows, {
					startDay: DAYS[0],
					endDay: DAYS[DAYS.length - 1],
					estimated: true,
				});
				expect(result.start).toEqual(model.first);
				let tasks = result.start.remaining;
				let time = result.start.minutes!;
				for (const [i, entry] of result.days.entries()) {
					expect({
						remaining: entry.tasks.remaining,
						minutes: entry.minutes!.remaining,
						unestimated: entry.unestimated,
					}).toEqual(model.ends[i]);
					const net = (m: typeof entry.tasks) =>
						m.added +
						m.reopened +
						m.reestimated -
						m.completed -
						m.removed -
						m.canceled;
					tasks += net(entry.tasks);
					time += net(entry.minutes!);
					expect(entry.tasks.remaining).toBe(tasks);
					expect(entry.minutes!.remaining).toBe(time);
				}
			}),
		);
	});

	it("agrees with the history, so the closing rows move nothing", () => {
		fc.assert(
			fc.property(history, ([start, steps]) => {
				const { rows, tasks } = simulate(start, steps);
				const closing: BurndownRow[] = tasks.flatMap((task, cardId) =>
					task.state === "out"
						? []
						: {
								cardId,
								kind: task.state === "open" ? "moved_on" : "closed",
								day: DAYS[DAYS.length - 1],
								minutes: null,
								missing: null,
							},
				);
				const range = {
					startDay: DAYS[0],
					endDay: DAYS[DAYS.length - 1],
					estimated: true,
				};
				const all = [...rows, ...closing];
				for (const { cardId } of closing) {
					const own = all.filter(
						(row) => row.cardId === cardId && row.kind !== "estimated",
					);
					const { state } = tasks[cardId];
					expect(outcomeOf(own)).toBe(state === "open" ? "moved_on" : state);
				}
				expect(burndown(all, range)).toEqual(burndown(rows, range));
			}),
		);
	});
});
