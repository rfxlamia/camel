// #411: the figures of a running sprint. Nothing here is stored.
import { db } from "../../db/kysely.js";
import { loadEstimatesForItems } from "../../lib/work-item-estimates.js";
import { workspaceToday } from "../workload/index.js";
import {
	type SprintCapacity,
	sprintCapacity,
} from "./tracker-sprint-capacity.js";
import {
	type Commitment,
	commitment,
	type EffortProgress,
	effortProgress,
	type SprintDays,
	type SprintHealth,
	sprintDays,
	sprintHealth,
	type TaskProgress,
	taskProgress,
} from "./tracker-sprint-progress.js";
import { selectSprints, serializeSprint } from "./tracker-sprint-rows.js";

export type SprintReport = {
	days: SprintDays;
	progress: TaskProgress;
	commitment: Commitment;
	/** Null while time estimates are off. */
	effort: EffortProgress | null;
	/** Null once overdue: no days are left. */
	capacity: SprintCapacity | null;
	health: SprintHealth;
};

/** The running sprint of a live project of this workspace that plans in them. */
async function runningSprint(workspaceId: number, sprintId: number) {
	const row = await selectSprints(db)
		.innerJoin("tracker_projects as p", "p.id", "s.project_id")
		.where("s.id", "=", sprintId)
		.where("p.workspace_id", "=", workspaceId)
		.where("p.deleted_at", "is", null)
		.where("p.sprints_enabled", "=", true)
		.select("p.time_estimates_enabled as estimatesOn")
		.executeTakeFirst();
	const sprint = row && serializeSprint(row);
	return sprint?.state === "running"
		? { sprint, estimatesOn: row!.estimatesOn }
		: null;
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
	const found = await runningSprint(workspaceId, sprintId);
	if (!found) return null;
	const { sprint, estimatesOn } = found;
	const [today, tasks, committed] = await Promise.all([
		workspaceToday(db, workspaceId, now),
		sprintTasks(sprint.id),
		committedTasks(sprint.id),
	]);
	const estimates = estimatesOn
		? await loadEstimatesForItems(
				db,
				tasks.map(({ id }) => id),
			)
		: null;
	// A running sprint has both dates (tracker_sprints_lifecycle).
	const { startDate, endDate } = sprint;
	const days = sprintDays(startDate!, endDate!, today);
	const capacity =
		days.overdueBy > 0
			? null
			: await sprintCapacity(
					workspaceId,
					{ id: sprint.id, startDate: startDate!, endDate: endDate! },
					today,
				);
	const progress = taskProgress(tasks);
	const overloaded = (capacity?.members ?? [])
		.filter((member) => member.overloaded)
		.map((member) => member.displayName);
	return {
		days,
		progress,
		health: sprintHealth({ days, progress, overloaded }),
		commitment: commitment(committed, tasks),
		capacity,
		effort:
			estimates &&
			effortProgress(
				tasks.map((task) => ({ ...task, estimate: estimates.get(task.id) })),
			),
	};
}
