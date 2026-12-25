import type { BurndownMovements, SprintBurndown } from "./trackerSprintApi";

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
