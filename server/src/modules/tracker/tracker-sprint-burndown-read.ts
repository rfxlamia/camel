// #413: the burndown of a running or ended sprint, from its log alone. Cards are
// never read, so nothing that happens to them later changes an ended sprint.
import { sql } from "kysely";
import { db } from "../../db/kysely.js";
import { workspaceToday } from "../workload/index.js";
import {
	type Burndown,
	type BurndownRow,
	burndown,
} from "./tracker-sprint-burndown.js";
import { rowEstimate } from "./tracker-sprint-outcomes.js";
import { endedEarly } from "./tracker-sprint-progress.js";

export type SprintBurndown = Burndown & {
	unit: "tasks" | "time";
	/** The planned end date, for the reader; the days stop at the actual one. */
	plannedEndDate: string;
	endedEarly: boolean;
	/** False for a sprint that ended before its zone was recorded: UTC. */
	zoneRecorded: boolean;
};

/** The zone of a sprint's days: recorded at its end, or the current one. */
export const sprintZone = sql<string>`CASE WHEN s.ended_at IS NULL
	THEN COALESCE((SELECT ws.timezone FROM workspace_settings AS ws
		WHERE ws.workspace_id = p.workspace_id), 'UTC')
	ELSE COALESCE(s.time_zone, 'UTC') END`;

/** A sprint that has started, in a live project of this workspace. */
const startedSprint = (workspaceId: number, sprintId: number) =>
	db
		.selectFrom("tracker_sprints as s")
		.innerJoin("tracker_projects as p", "p.id", "s.project_id")
		.select([
			"s.ended_at",
			"s.time_zone",
			"s.estimates_used",
			"p.time_estimates_enabled as estimatesOn",
			sprintZone.as("zone"),
			sql<string>`to_char(s.started_at AT TIME ZONE (${sprintZone}), 'YYYY-MM-DD')`.as(
				"startDay",
			),
			sql<
				string | null
			>`to_char(s.ended_at AT TIME ZONE (${sprintZone}), 'YYYY-MM-DD')`.as(
				"endDay",
			),
			sql<string>`to_char(s.end_date, 'YYYY-MM-DD')`.as("endDate"),
		])
		.where("s.id", "=", sprintId)
		.where("s.started_at", "is not", null)
		.where("p.workspace_id", "=", workspaceId)
		.where("p.deleted_at", "is", null)
		.executeTakeFirst();

const readRows = (sprintId: number, zone: string) =>
	db
		.selectFrom("tracker_sprint_events")
		.select([
			"card_id as cardId",
			"kind",
			"estimate_minutes as minutes",
			"estimate_missing as missing",
			sql<string>`to_char(created_at AT TIME ZONE ${zone}, 'YYYY-MM-DD')`.as(
				"day",
			),
		])
		.where("sprint_id", "=", sprintId)
		.orderBy("id")
		.execute() as Promise<BurndownRow[]>;

/** `null` unless the sprint has started in a live project of this workspace. */
export async function sprintBurndown(
	workspaceId: number,
	sprintId: number,
): Promise<SprintBurndown | null> {
	const sprint = await startedSprint(workspaceId, sprintId);
	if (!sprint) return null;
	const running = sprint.ended_at === null;
	const rows = await readRows(sprintId, sprint.zone);
	// A running sprint follows the current setting, an ended one what it recorded.
	const used = running ? sprint.estimatesOn : sprint.estimates_used;
	const estimated =
		used && rows.some((row) => rowEstimate(row)?.minutes != null);
	let endDay = sprint.endDay;
	if (endDay === null) {
		const today = await workspaceToday(db, workspaceId, new Date());
		endDay = today > sprint.startDay ? today : sprint.startDay;
	}
	return {
		unit: estimated ? "time" : "tasks",
		plannedEndDate: sprint.endDate,
		endedEarly: !running && endedEarly(endDay, sprint.endDate),
		zoneRecorded: running || sprint.time_zone !== null,
		...burndown(rows, { startDay: sprint.startDay, endDay, estimated }),
	};
}
