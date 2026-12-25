// #411: the figures of a running sprint. Nothing here is stored.
import { db } from "../../db/kysely.js";
import { workspaceToday } from "../workload/index.js";
import {
	type Commitment,
	commitment,
	type SprintDays,
	sprintDays,
	type TaskProgress,
	taskProgress,
} from "./tracker-sprint-progress.js";
import { selectSprints, serializeSprint } from "./tracker-sprint-rows.js";

export type SprintReport = {
	days: SprintDays;
	progress: TaskProgress;
	commitment: Commitment;
};

/** The running sprint of a live project of this workspace that plans in them. */
async function runningSprint(workspaceId: number, sprintId: number) {
	const row = await selectSprints(db)
		.innerJoin("tracker_projects as p", "p.id", "s.project_id")
		.where("s.id", "=", sprintId)
		.where("p.workspace_id", "=", workspaceId)
		.where("p.deleted_at", "is", null)
		.where("p.sprints_enabled", "=", true)
		.executeTakeFirst();
	const sprint = row && serializeSprint(row);
	return sprint?.state === "running" ? sprint : null;
}

/** The Tasks in the sprint now; only Tasks can be in one. */
const sprintTasks = (sprintId: number) =>
	db
		.selectFrom("cards as c")
		.leftJoin("tracker_vocabularies as st", "st.id", "c.status_id")
		.select(["c.id", "st.category"])
		.where("c.sprint_id", "=", sprintId)
		.where("c.deleted_at", "is", null)
		.execute();

/** The Tasks the sprint log recorded at the start (#409). */
const committedTasks = async (sprintId: number) =>
	(
		await db
			.selectFrom("tracker_sprint_events")
			.select("card_id")
			.where("sprint_id", "=", sprintId)
			.where("kind", "=", "in_scope")
			.execute()
	).map((row) => row.card_id);

export async function sprintReport(
	workspaceId: number,
	sprintId: number,
	now = new Date(),
): Promise<SprintReport | null> {
	const sprint = await runningSprint(workspaceId, sprintId);
	if (!sprint) return null;
	const [today, tasks, committed] = await Promise.all([
		workspaceToday(db, workspaceId, now),
		sprintTasks(sprint.id),
		committedTasks(sprint.id),
	]);
	// A running sprint has both dates (tracker_sprints_lifecycle).
	const { startDate, endDate } = sprint;
	return {
		days: sprintDays(startDate!, endDate!, today),
		progress: taskProgress(tasks),
		commitment: commitment(committed, tasks),
	};
}
