// #475: when an Epic may be Done. #633: open Tasks no longer stop it; the
// member gives a reason instead, as for a Phase.
import { sql } from "kysely";
import type { DBExecutor } from "../../db/kysely.js";

export type CompletionRefusal = { error: string; code: string };

/** Open Tasks of the Epic: not deleted, not completed, not canceled. */
export async function openTaskCount(
	trx: DBExecutor,
	epicId: number,
): Promise<number> {
	const { open } = await trx
		.selectFrom("cards as c")
		.leftJoin("tracker_vocabularies as st", "st.id", "c.status_id")
		.select(
			sql<number>`(count(*) FILTER (
				WHERE COALESCE(st.category, '') NOT IN ('completed', 'canceled')
			))::int`.as("open"),
		)
		.where("c.epic_id", "=", epicId)
		.where("c.item_type", "=", "task")
		.where("c.deleted_at", "is", null)
		.executeTakeFirstOrThrow();
	return open;
}

/**
 * Why the Epic cannot be Done yet, or `null`. Lock the Epic's row first: a
 * Subtask that opens under it then waits, so this count holds until commit.
 */
export async function completionRefusal(
	trx: DBExecutor,
	epicId: number,
): Promise<CompletionRefusal | null> {
	// Only a canceled Task can still have them here (#476).
	const { open_subtasks } = await trx
		.selectFrom("cards as c")
		.select(
			sql<number>`(
				SELECT count(*) FROM cards AS sub
				JOIN cards AS task ON task.id = sub.parent_id
				JOIN tracker_vocabularies AS task_st ON task_st.id = task.status_id
				LEFT JOIN tracker_vocabularies AS sub_st ON sub_st.id = sub.status_id
				WHERE task.epic_id = ${epicId} AND task.deleted_at IS NULL
				  AND task_st.category = 'canceled'
				  AND sub.deleted_at IS NULL
				  AND COALESCE(sub_st.category, '') NOT IN ('completed', 'canceled')
			)::int`.as("open_subtasks"),
		)
		.where("c.id", "=", epicId)
		.executeTakeFirstOrThrow();
	if (open_subtasks > 0) {
		const subtasks =
			open_subtasks === 1 ? "1 open Subtask" : `${open_subtasks} open Subtasks`;
		return {
			error: `Finish or cancel the ${subtasks} under this Epic's canceled tasks first.`,
			code: "epic_has_open_subtasks",
		};
	}
	return null;
}

export const REASON_MAX = 500;

export type Completion =
	| { kind: "invalid"; error: string; fieldErrors: Record<string, string> }
	| {
			kind: "ok";
			/** Columns to write: the completion date and the reason, if any. */
			set: Record<string, unknown>;
			details: Record<string, unknown>;
	  };

/**
 * What completing the Epic writes. As for a Phase, open Tasks need a reason and
 * stay open; the date is today unless given, and not after tomorrow.
 */
export async function planCompletion(
	trx: DBExecutor,
	epicId: number,
	input: { completedOn?: string; reason?: string },
): Promise<Completion> {
	const open = await openTaskCount(trx, epicId);
	const reason = input.reason || null;
	if (open > 0 && !reason) {
		const tasks = open === 1 ? "1 open task" : `${open} open tasks`;
		const error = `This Epic has ${tasks}. Give a reason to complete it.`;
		return { kind: "invalid", error, fieldErrors: { reason: error } };
	}
	if (input.completedOn !== undefined) {
		const { future } = await sql<{ future: boolean }>`
			SELECT ${input.completedOn}::date > current_date + 1 AS future
		`
			.execute(trx)
			.then((r) => r.rows[0]!);
		if (future) {
			const error = "completedOn cannot be in the future";
			return { kind: "invalid", error, fieldErrors: { completedOn: error } };
		}
	}
	const kept = open > 0 ? reason : null;
	return {
		kind: "ok",
		set: {
			completed_on:
				input.completedOn === undefined
					? sql`current_date`
					: sql`${input.completedOn}::date`,
			completion_reason: kept,
		},
		details: { openTasks: open, reason: kept },
	};
}
