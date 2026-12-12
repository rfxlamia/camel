import { sql } from "kysely";
import { derivePrefix, formatKey } from "../../core/tracker-key.js";
import type { DBExecutor } from "../../db/kysely.js";
import { statusGroupExpression } from "../my-work/index.js";
import { openAssignedRows } from "./workload-query.js";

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
	const dueDate = sql<
		string | null
	>`CASE WHEN c.column_id IS NULL THEN c.end_date::text ELSE c.due_date::text END`;
	const rows = await openAssignedRows(executor, workspaceId)
		.innerJoin("workspaces as w", "w.id", "c.workspace_id")
		.where("ca.user_id", "=", userId)
		.select([
			"c.id",
			"c.key_number",
			"c.column_id",
			"c.title",
			"tp.id as project_id",
			"tp.name as project_name",
			"st.name as status_name",
			"pr.name as priority_name",
			"w.name as workspace_name",
			sql<boolean>`${group} = 1`.as("in_progress"),
			dueDate.as("due_date"),
		])
		.orderBy(sql`CASE WHEN ${group} = 1 THEN 0 ELSE 1 END`)
		.orderBy(sql`${dueDate} ASC NULLS LAST`)
		.orderBy("c.key_number")
		.execute();

	return rows.map((row) => ({
		id: row.id,
		key: formatKey(derivePrefix(row.workspace_name), row.key_number!),
		source: row.column_id === null ? "tracker" : "board",
		title: row.title,
		projectId: row.project_id,
		projectName: row.project_name,
		status: { name: row.status_name, inProgress: row.in_progress },
		priority: row.priority_name,
		dueDate: row.due_date,
	}));
}
