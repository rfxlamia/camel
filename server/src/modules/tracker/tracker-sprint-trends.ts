// #413: what a project's ended sprints finished, from their logs alone, as
// their histories read them.
import { sql } from "kysely";
import { db } from "../../db/kysely.js";
import type { EstimateFigures } from "../../lib/work-item-estimates.js";
import { sprintZone } from "./tracker-sprint-burndown-read.js";
import { historyOf, readLog } from "./tracker-sprint-history.js";
import { endedEarly, totalEstimates } from "./tracker-sprint-progress.js";

export type TrendSprint = {
	id: number;
	name: string;
	plannedEndDate: string;
	/** "YYYY-MM-DD" in the sprint's recorded zone. */
	endedDay: string;
	endedEarly: boolean;
	completed: number;
	/**
	 * The known time of the completed Tasks; null while time estimates are off,
	 * or when the sprint recorded none. Null minutes are unknown, not none.
	 */
	effort: EstimateFigures | null;
};

export type SprintAverages = {
	/** How many sprints were not ended early. */
	sprints: number;
	tasks: number | null;
	/** Of those, how many recorded estimates. */
	timeSprints: number;
	minutes: number | null;
	/** Completed Tasks of those that are not fully estimated. */
	missing: number;
};

export type SprintTrends = {
	timeEstimatesOn: boolean;
	/** Oldest first. */
	sprints: TrendSprint[];
	average: SprintAverages;
};

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

/** Over the sprints that ran to their planned end date or past it. */
export function sprintAverages(
	entries: readonly Pick<TrendSprint, "completed" | "effort" | "endedEarly">[],
): SprintAverages {
	const full = entries.filter((entry) => !entry.endedEarly);
	const efforts = full.flatMap(({ effort }) => effort ?? []);
	const known = efforts.flatMap(({ minutes }) => minutes ?? []);
	return {
		sprints: full.length,
		tasks: full.length
			? Math.round((sum(full.map((e) => e.completed)) * 10) / full.length) / 10
			: null,
		timeSprints: efforts.length,
		minutes: known.length ? Math.round(sum(known) / efforts.length) : null,
		missing: sum(efforts.map(({ missing }) => missing)),
	};
}

const endedSprints = (projectId: number) =>
	db
		.selectFrom("tracker_sprints as s")
		.innerJoin("tracker_projects as p", "p.id", "s.project_id")
		.select([
			"s.id",
			"s.name",
			"s.estimates_used",
			sql<string>`to_char(s.ended_at AT TIME ZONE (${sprintZone}), 'YYYY-MM-DD')`.as(
				"endedDay",
			),
			sql<string>`to_char(s.end_date, 'YYYY-MM-DD')`.as("endDate"),
		])
		.where("s.project_id", "=", projectId)
		.where("s.ended_at", "is not", null)
		.orderBy("s.ended_at")
		.orderBy("s.number")
		.execute();

/** `null` unless the project is a live one of this workspace. */
export async function sprintTrends(
	workspaceId: number,
	projectId: number,
): Promise<SprintTrends | null> {
	const project = await db
		.selectFrom("tracker_projects")
		.select("time_estimates_enabled as timeEstimatesOn")
		.where("id", "=", projectId)
		.where("workspace_id", "=", workspaceId)
		.where("deleted_at", "is", null)
		.executeTakeFirst();
	if (!project) return null;
	const ended = await endedSprints(projectId);
	// An empty list is no valid SQL.
	const log = ended.length ? await readLog(ended.map(({ id }) => id)) : [];
	const sprints = ended.map((sprint): TrendSprint => {
		const history = historyOf(
			log.filter((row) => row.sprint_id === sprint.id),
			sprint.estimates_used,
		);
		const completed = history.tasks.filter((t) => t.outcome === "completed");
		const effort = () =>
			completed.length
				? totalEstimates(completed.flatMap((t) => t.estimate?.to ?? []))
				: { minutes: 0, missing: 0 };
		return {
			id: sprint.id,
			name: sprint.name,
			plannedEndDate: sprint.endDate,
			endedDay: sprint.endedDay,
			endedEarly: endedEarly(sprint.endedDay, sprint.endDate),
			completed: completed.length,
			effort: project.timeEstimatesOn && history.estimate ? effort() : null,
		};
	});
	return {
		timeEstimatesOn: project.timeEstimatesOn,
		sprints,
		average: sprintAverages(sprints),
	};
}
