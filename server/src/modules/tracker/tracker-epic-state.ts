// #475: when an Epic may be Done.
import { sql } from "kysely";
import type { DBExecutor } from "../../db/kysely.js";

export type CompletionRefusal = { error: string; code: string };

/**
 * Why the Epic cannot be Done yet, or `null`. Lock the Epic's row first: a
 * Task that opens under it then waits, so this count holds until commit. The
 * Tasks are not locked, because their writers hold them while they wait.
 */
export async function completionRefusal(
	trx: DBExecutor,
	epicId: number,
): Promise<CompletionRefusal | null> {
	const { open, completed, open_subtasks } = await trx
		.selectFrom("cards as c")
		.leftJoin("tracker_vocabularies as st", "st.id", "c.status_id")
		.select([
			sql<number>`(count(*) FILTER (
				WHERE COALESCE(st.category, '') NOT IN ('completed', 'canceled')
			))::int`.as("open"),
			sql<number>`(count(*) FILTER (WHERE st.category = 'completed'))::int`.as(
				"completed",
			),
			// Read with the Tasks, so a Task canceled meanwhile counts one way.
			sql<number>`(
				SELECT count(*) FROM cards AS sub
				JOIN cards AS task ON task.id = sub.parent_id
				LEFT JOIN tracker_vocabularies AS sub_st ON sub_st.id = sub.status_id
				WHERE task.epic_id = ${epicId} AND task.deleted_at IS NULL
				  AND sub.deleted_at IS NULL
				  AND COALESCE(sub_st.category, '') NOT IN ('completed', 'canceled')
			)::int`.as("open_subtasks"),
		])
		.where("c.epic_id", "=", epicId)
		.where("c.deleted_at", "is", null)
		.executeTakeFirstOrThrow();
	if (open > 0) {
		const tasks = open === 1 ? "1 open task" : `${open} open tasks`;
		return {
			error: `Finish or cancel this Epic's ${tasks} first.`,
			code: "epic_has_open_tasks",
		};
	}
	// Only a canceled Task can still have them here (#476).
	if (open_subtasks > 0) {
		const subtasks =
			open_subtasks === 1 ? "1 open Subtask" : `${open_subtasks} open Subtasks`;
		return {
			error: `Finish or cancel the ${subtasks} under this Epic's canceled tasks first.`,
			code: "epic_has_open_subtasks",
		};
	}
	if (completed === 0) {
		return {
			error: "Complete at least one task before you mark this Epic as Done.",
			code: "epic_has_no_completed_task",
		};
	}
	return null;
}
