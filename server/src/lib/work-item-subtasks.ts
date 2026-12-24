// #476: what a Subtask takes from its parent Task, and a Task's Subtask counts.
// A Subtask stores no project or Epic, so it always reports its parent's.
// The fragments expect `cards as c` and `leftJoin("cards as par", ...)`.
import { sql } from "kysely";
import { formatKey } from "../core/tracker-key.js";

export const effectiveProjectId = sql<
	number | null
>`COALESCE(par.project_id, c.project_id)`;

const liveSubtasks = (filter: ReturnType<typeof sql>) =>
	sql<number>`(SELECT count(*)::int FROM cards AS sub
		LEFT JOIN tracker_vocabularies AS sub_st ON sub_st.id = sub.status_id
		WHERE sub.parent_id = c.id AND sub.deleted_at IS NULL AND ${filter})`;

/** Select list for the inherited fields, the parent and the counts. */
export const subtaskSelection = [
	effectiveProjectId.as("project_id"),
	sql<number | null>`COALESCE(par.epic_id, c.epic_id)`.as("epic_id"),
	sql<number | null>`c.parent_id`.as("parent_id"),
	sql<number | null>`par.key_number`.as("parent_key_number"),
	sql<string | null>`par.title`.as("parent_title"),
	liveSubtasks(sql`sub_st.category = 'completed'`).as("subtasks_done"),
	liveSubtasks(sql`sub_st.category IS DISTINCT FROM 'canceled'`).as(
		"subtasks_total",
	),
	liveSubtasks(sql`sub_st.category = 'canceled'`).as("subtasks_canceled"),
] as const;

export type SubtaskFieldsRow = {
	parent_id?: number | null;
	parent_key_number?: number | null;
	parent_title?: string | null;
	subtasks_done?: number | null;
	subtasks_total?: number | null;
	subtasks_canceled?: number | null;
};

/** `total` leaves out canceled Subtasks; `parent` is null on a Task. */
export function serializeSubtaskFields(row: SubtaskFieldsRow, prefix: string) {
	return {
		parent:
			row.parent_id == null
				? null
				: {
						id: row.parent_id,
						key: formatKey(prefix, row.parent_key_number!),
						title: row.parent_title ?? "",
					},
		subtasks: {
			done: row.subtasks_done ?? 0,
			total: row.subtasks_total ?? 0,
			canceled: row.subtasks_canceled ?? 0,
		},
	};
}
