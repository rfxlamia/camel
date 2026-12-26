import { sql } from "kysely";
import type { DBExecutor } from "../../db/kysely.js";
import { notArchived } from "../../lib/archived-projects.js";
import { selectWorkItemRows } from "../../lib/work-item-response.js";
import { statusGroupExpression } from "./my-work-query.js";

/** Due-date pressure on a person's open work, for the sidebar nudge card. */
export interface MyWorkNudge {
	overdue: number;
	/** Due from today through six days ahead, in each workspace's timezone. */
	dueSoon: number;
	/** Earliest and latest due-soon date (YYYY-MM-DD), null when none. */
	firstDue: string | null;
	lastDue: string | null;
}

export interface MyWorkSummary {
	count: number;
	nudge: MyWorkNudge;
}

/** Open, keyed work items assigned to the user in workspaces they belong to. */
function assignedActiveRows(executor: DBExecutor, userId: number) {
	return selectWorkItemRows(executor)
		.clearSelect()
		.innerJoin("card_assignees as ca", "ca.card_id", "c.id")
		.innerJoin("workspace_members as wm", "wm.workspace_id", "c.workspace_id")
		.where("ca.user_id", "=", userId)
		.where("wm.user_id", "=", userId)
		.where("c.deleted_at", "is", null)
		.where("c.key_number", "is not", null)
		.where(notArchived)
		.where(sql<boolean>`${statusGroupExpression()} NOT IN (2,3)`);
}

function safeCount(value: unknown): number {
	const count = Number(value);
	if (!Number.isSafeInteger(count) || count < 0)
		throw new Error("Invalid task count");
	return count;
}

/** Counts assignments directly, independently of list pagination and filters. */
export async function countAssignedActiveTasks(
	executor: DBExecutor,
	userId: number,
): Promise<number> {
	const row = await assignedActiveRows(executor, userId)
		.select(sql<string>`count(*)`.as("count"))
		.executeTakeFirstOrThrow();
	return safeCount(row.count);
}

/** The count plus how much of that work is overdue or due this week. */
export async function summarizeAssignedActiveTasks(
	executor: DBExecutor,
	userId: number,
): Promise<MyWorkSummary> {
	// Board cards carry due_date; Tracker items (no column) carry end_date.
	const due = sql`(CASE WHEN c.column_id IS NULL THEN c.end_date ELSE c.due_date END)`;
	const today = sql`(now() AT TIME ZONE COALESCE(wset.timezone, 'UTC'))::date`;
	const soon = sql`${due} BETWEEN ${today} AND ${today} + 6`;
	const row = await assignedActiveRows(executor, userId)
		.leftJoin(
			"workspace_settings as wset",
			"wset.workspace_id",
			"c.workspace_id",
		)
		.select([
			sql<string>`count(*)`.as("count"),
			sql<string>`count(*) FILTER (WHERE ${due} < ${today})`.as("overdue"),
			sql<string>`count(*) FILTER (WHERE ${soon})`.as("due_soon"),
			sql<string | null>`(min(${due}) FILTER (WHERE ${soon}))::text`.as(
				"first_due",
			),
			sql<string | null>`(max(${due}) FILTER (WHERE ${soon}))::text`.as(
				"last_due",
			),
		])
		.executeTakeFirstOrThrow();
	return {
		count: safeCount(row.count),
		nudge: {
			overdue: safeCount(row.overdue),
			dueSoon: safeCount(row.due_soon),
			firstDue: row.first_due,
			lastDue: row.last_due,
		},
	};
}
