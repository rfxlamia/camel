// #475: an Epic's state. Only a member changes it, and Done must be earned.
import { sql } from "kysely";
import type { DBExecutor } from "../../db/kysely.js";

export const EPIC_STATES = [
	"planned",
	"in_progress",
	"done",
	"canceled",
] as const;
export type EpicState = (typeof EPIC_STATES)[number];

/** Epics use the workspace's status slots; both slots before work are Planned. */
export function epicState(slot: string | null): EpicState {
	return slot === "in_progress" || slot === "done" || slot === "canceled"
		? slot
		: "planned";
}

export async function statusIdForEpicState(
	trx: DBExecutor,
	workspaceId: number,
	state: EpicState,
): Promise<number> {
	const status = await trx
		.selectFrom("tracker_vocabularies")
		.select("id")
		.where("workspace_id", "=", workspaceId)
		.where("kind", "=", "status")
		.where("slot", "=", state === "planned" ? "backlog" : state)
		.executeTakeFirstOrThrow();
	return status.id;
}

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
	const { open, completed } = await trx
		.selectFrom("cards as c")
		.leftJoin("tracker_vocabularies as st", "st.id", "c.status_id")
		.select([
			sql<number>`(count(*) FILTER (
				WHERE COALESCE(st.category, '') NOT IN ('completed', 'canceled')
			))::int`.as("open"),
			sql<number>`(count(*) FILTER (WHERE st.category = 'completed'))::int`.as(
				"completed",
			),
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
	if (completed === 0) {
		return {
			error: "Complete at least one task before you mark this Epic as Done.",
			code: "epic_has_no_completed_task",
		};
	}
	return null;
}
