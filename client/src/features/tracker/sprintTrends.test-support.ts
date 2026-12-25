import type { SprintTrends, TrendSprint } from "./trackerSprintApi";

const sprint = (
	id: number,
	completed: number,
	effort: TrendSprint["effort"],
	endedEarly = false,
): TrendSprint => ({
	id,
	name: `Sprint ${id}`,
	plannedEndDate: "2026-03-20",
	endedDay: `2026-03-0${id}`,
	endedEarly,
	completed,
	effort,
});

export const trends: SprintTrends = {
	timeEstimatesOn: true,
	sprints: [
		sprint(1, 4, { minutes: 90, missing: 1 }),
		sprint(2, 1, null, true),
		sprint(3, 2, { minutes: null, missing: 2 }),
		sprint(4, 0, { minutes: 0, missing: 0 }),
	],
	average: {
		sprints: 3,
		tasks: 2,
		timeSprints: 3,
		minutes: 30,
		missing: 3,
	},
};
