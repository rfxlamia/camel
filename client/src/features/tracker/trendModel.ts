// #413: how the trends read in their charts.
import type { SprintTrends, TrendSprint } from "./trackerSprintApi";

export type TrendPoint = {
	label: string;
	/** The figure of a sprint that ran to its end, or of one ended early. */
	full: number | null;
	early: number | null;
};

/** Tasks done, or hours. Unknown time draws no bar, so it never reads as 0. */
export function trendPoints(
	data: SprintTrends,
	unit: "tasks" | "time",
): TrendPoint[] {
	const value = ({ completed, effort }: TrendSprint) => {
		if (unit === "tasks") return completed;
		const minutes = effort?.minutes ?? null;
		return minutes === null ? null : Math.round((minutes / 60) * 100) / 100;
	};
	return data.sprints.map((sprint) => ({
		label: sprint.endedEarly ? `${sprint.name} (early)` : sprint.name,
		full: sprint.endedEarly ? null : value(sprint),
		early: sprint.endedEarly ? value(sprint) : null,
	}));
}
