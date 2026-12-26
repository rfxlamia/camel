// #476: what a Subtask takes from its parent Task, and a Task's Subtask counts.
// A Subtask stores no project, Epic or sprint, so it reports its parent's.
// The fragments expect `cards as c` and `leftJoin("cards as par", ...)`.
import { sql } from "kysely";
import { formatKey } from "../core/tracker-key.js";
import type { DBExecutor } from "../db/kysely.js";
import { isArchivedWork } from "./archived-projects.js";

export const SUBTASK_PLACEMENT_MESSAGE =
	"A Subtask follows its Task's project, phase and Epic.";
/**
 * Locks a Subtask's Task when writing this status opens the Subtask, so the
 * `cards_check_subtask` trigger need not wait for it. A caller may hold a
 * column that the Task's own move waits for, so a locked Task fails at once;
 * run the transaction in `retryWhileBusy`. The Subtask must be locked.
 * With `inColumn` it does this only for a Task in that column: call it before
 * locking the column's cards, and again without it before the write.
 */
export async function lockParentToOpen(
	trx: DBExecutor,
	card: { parent_id: number | null; status_id: number | null },
	statusId: number,
	{ inColumn }: { inColumn?: number } = {},
): Promise<void> {
	const { parent_id: parentId, status_id: storedStatusId } = card;
	if (parentId === null || storedStatusId === null) return;
	const categories = await trx
		.selectFrom("tracker_vocabularies")
		.select(["id", "category"])
		.where("id", "in", [storedStatusId, statusId])
		.execute();
	const isClosed = (id: number) =>
		["completed", "canceled"].includes(
			categories.find((row) => row.id === id)?.category ?? "",
		);
	if (!isClosed(storedStatusId) || isClosed(statusId)) return;
	await trx
		.selectFrom("cards")
		.select("id")
		.where("id", "=", parentId)
		.$if(inColumn !== undefined, (qb) =>
			qb.where("column_id", "=", inColumn as number),
		)
		.forNoKeyUpdate()
		.noWait()
		.execute();
}

/**
 * Counts deleted Subtasks too, because they can come back. Lock the Task's row
 * first, so no Subtask is added after the answer.
 */
export async function hasSubtasks(
	trx: DBExecutor,
	taskId: number,
): Promise<boolean> {
	const row = await trx
		.selectFrom("cards")
		.select("id")
		.where("parent_id", "=", taskId)
		.limit(1)
		.executeTakeFirst();
	return row !== undefined;
}

export const effectiveProjectId = sql<
	number | null
>`COALESCE(par.project_id, c.project_id)`;

const liveSubtasks = (filter: ReturnType<typeof sql>) =>
	sql<number>`(SELECT count(*)::int FROM cards AS sub
		LEFT JOIN tracker_vocabularies AS sub_st ON sub_st.id = sub.status_id
		WHERE sub.parent_id = c.id AND sub.deleted_at IS NULL AND ${filter})`;

/**
 * The current sprint of the Task or of the Subtask's Task (#409). Planned
 * sprints are hidden while the project has sprint planning off.
 */
export const effectiveSprintId = sql<number | null>`(SELECT s.id
	FROM tracker_sprints AS s JOIN tracker_projects AS sp ON sp.id = s.project_id
	WHERE s.id = COALESCE(par.sprint_id, c.sprint_id)
		AND s.ended_at IS NULL AND s.deleted_at IS NULL AND sp.sprints_enabled)`;

/** Select list for the inherited fields, the parent and the counts. */
export const subtaskSelection = [
	effectiveProjectId.as("project_id"),
	isArchivedWork("c").as("project_archived"),
	sql<number | null>`COALESCE(par.epic_id, c.epic_id)`.as("epic_id"),
	effectiveSprintId.as("sprint_id"),
	sql<number | null>`c.sprint_position`.as("sprint_position"),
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
	project_archived?: boolean;
	sprint_id?: number | null;
	sprint_position?: number | null;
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
		/** Only on an item of an archived project (#564), which is read only. */
		...(row.project_archived && { projectArchived: true }),
		sprintId: row.sprint_id ?? null,
		sprintPosition: row.sprint_position ?? null,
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
