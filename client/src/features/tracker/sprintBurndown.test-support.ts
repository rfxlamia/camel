import type {
	BurndownDay,
	BurndownMovements,
	SprintBurndown,
} from "./trackerSprintApi";

const moved = (changes: Partial<BurndownMovements>): BurndownMovements => ({
	remaining: 0,
	added: 0,
	removed: 0,
	completed: 0,
	reopened: 0,
	canceled: 0,
	reestimated: 0,
	...changes,
});

export const taskBurndown: SprintBurndown = {
	unit: "tasks",
	plannedEndDate: "2026-03-10",
	endedEarly: false,
	zoneRecorded: true,
	start: { remaining: 3, minutes: null, unestimated: null },
	days: [
		{
			date: "2026-03-02",
			tasks: moved({
				remaining: 3,
				completed: 1,
				added: 1,
				reopened: 1,
				removed: 1,
			}),
			minutes: null,
			unestimated: null,
		},
		{
			date: "2026-03-03",
			tasks: moved({ remaining: 1, completed: 1, canceled: 1 }),
			minutes: null,
			unestimated: null,
		},
	],
};

export const timeBurndown: SprintBurndown = {
	unit: "time",
	plannedEndDate: "2026-03-10",
	endedEarly: false,
	zoneRecorded: true,
	start: { remaining: 3, minutes: 180, unestimated: 1 },
	days: [
		{
			date: "2026-03-02",
			tasks: moved({ remaining: 2, completed: 1 }),
			minutes: moved({ remaining: 90, completed: 60, reestimated: -30 }),
			unestimated: 2,
		},
	],
};

type DaySpec = Partial<BurndownMovements> & { unestimated?: number | null };

/** A sprint from day specs; days run from 2026-03-01 and `remaining` follows. */
export function burndownOf(
	specs: DaySpec[],
	{
		unit = "tasks",
		start = 40,
	}: { unit?: SprintBurndown["unit"]; start?: number } = {},
): SprintBurndown {
	let remaining = start;
	const days: BurndownDay[] = specs.map(
		({ unestimated = null, ...spec }, i) => {
			remaining +=
				(spec.added ?? 0) +
				(spec.reopened ?? 0) -
				(spec.completed ?? 0) -
				(spec.removed ?? 0) -
				(spec.canceled ?? 0);
			const tasks = moved({ ...spec, remaining });
			return {
				date: `2026-03-${String(i + 1).padStart(2, "0")}`,
				tasks,
				minutes: unit === "time" ? { ...tasks } : null,
				unestimated,
			};
		},
	);
	return {
		unit,
		plannedEndDate: "2026-03-30",
		endedEarly: false,
		zoneRecorded: true,
		start: { remaining: start, minutes: null, unestimated: null },
		days,
	};
}

export const steadyDays = (n: number, completed = 1): DaySpec[] =>
	Array.from({ length: n }, () => ({ completed }));
