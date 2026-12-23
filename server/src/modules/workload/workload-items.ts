import { sql } from "kysely";
import { derivePrefix, formatKey } from "../../core/tracker-key.js";
import type { DBExecutor } from "../../db/kysely.js";
import { statusGroupExpression } from "../my-work/index.js";
import { openAssignedRows, openRows } from "./workload-query.js";

/** One open item in a member's drill-down list. */
export interface WorkloadItem {
	id: number;
	key: string;
	source: "board" | "tracker";
	title: string;
	projectId: number | null;
	projectName: string | null;
	status: { name: string; inProgress: boolean };
	priority: string | null;
	/** YYYY-MM-DD: board due date, tracker end date (My Work's rule). */
	dueDate: string | null;
}

/** Board cards are due on due_date, Tracker items on end_date (My Work's rule). */
const dueDate = sql<
	string | null
>`(CASE WHEN c.column_id IS NULL THEN c.end_date ELSE c.due_date END)::text`;

/** Columns every drill-down row needs; `w` and `tp` must already be joined. */
const itemColumns = [
	"c.id",
	"c.key_number",
	"c.column_id",
	"c.title",
	"tp.id as project_id",
	"tp.name as project_name",
	"st.name as status_name",
	"pr.name as priority_name",
	"w.name as workspace_name",
] as const;

interface ItemRow {
	id: number;
	key_number: number | null;
	column_id: number | null;
	title: string;
	project_id: number | null;
	project_name: string | null;
	status_name: string;
	priority_name: string | null;
	workspace_name: string;
	in_progress: boolean;
	due_date: string | null;
}

function toWorkloadItem(row: ItemRow): WorkloadItem {
	return {
		id: row.id,
		key: formatKey(derivePrefix(row.workspace_name), row.key_number!),
		source: row.column_id === null ? "tracker" : "board",
		title: row.title,
		projectId: row.project_id,
		projectName: row.project_name,
		status: { name: row.status_name, inProgress: row.in_progress },
		priority: row.priority_name,
		dueDate: row.due_date,
	};
}

/**
 * A member's open items, in-progress first, then by due date (missing last),
 * then by key. Not capped: the drill-down shows the full list.
 */
export async function listMemberOpenItems(
	executor: DBExecutor,
	workspaceId: number,
	userId: number,
): Promise<WorkloadItem[]> {
	const group = statusGroupExpression();
	const rows = await openAssignedRows(executor, workspaceId)
		.innerJoin("workspaces as w", "w.id", "c.workspace_id")
		.where("ca.user_id", "=", userId)
		.select([
			...itemColumns,
			sql<boolean>`${group} = 1`.as("in_progress"),
			dueDate.as("due_date"),
		])
		.orderBy(sql`CASE WHEN ${group} = 1 THEN 0 ELSE 1 END`)
		.orderBy(sql`${dueDate} ASC NULLS LAST`)
		.orderBy("c.key_number")
		.execute();
	return rows.map(toWorkloadItem);
}

/**
 * Open items in the whole workspace due before today in its timezone, oldest
 * due date first. Not capped: the Dashboard count is this list's length.
 */
export async function listOverdueItems(
	executor: DBExecutor,
	workspaceId: number,
	now: Date = new Date(),
): Promise<WorkloadItem[]> {
	const today = sql`(${now}::timestamptz AT TIME ZONE COALESCE(ws.timezone, 'UTC'))::date`;
	const rows = await openRows(executor, workspaceId)
		.leftJoin("tracker_projects as tp", (join) =>
			join.onRef("tp.id", "=", "c.project_id").on("tp.deleted_at", "is", null),
		)
		.innerJoin("workspaces as w", "w.id", "c.workspace_id")
		.leftJoin("workspace_settings as ws", "ws.workspace_id", "c.workspace_id")
		.where(sql<boolean>`${dueDate}::date < ${today}`)
		.select([
			...itemColumns,
			sql<boolean>`${statusGroupExpression()} = 1`.as("in_progress"),
			dueDate.as("due_date"),
		])
		.orderBy(dueDate)
		.orderBy("c.key_number")
		.execute();
	return rows.map(toWorkloadItem);
}
