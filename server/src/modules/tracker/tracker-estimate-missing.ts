// #410: the missing parts that somebody can be asked for.
import { type RawBuilder, sql } from "kysely";
import type { DBExecutor } from "../../db/kysely.js";

/**
 * One row per unknown part that counts in the estimate of its Task: of the Task
 * itself while it counts its assignees, or of a Subtask while it adds those up.
 * Item and Task are live and open, and the project has estimates on. A request
 * applies while its item and person are in here. Not a view, because that would
 * block later changes of `cards`.
 */
export const missingParts = sql<{
	card_id: number;
	user_id: number;
	task_id: number;
	sprint_id: number | null;
	project_id: number;
	workspace_id: number;
}>`(
	SELECT i.id AS card_id, a.user_id, t.id AS task_id, t.sprint_id,
		t.project_id, t.workspace_id
	FROM cards AS i
	JOIN cards AS t ON t.id = COALESCE(i.parent_id, i.id)
	JOIN tracker_projects AS p ON p.id = t.project_id
	JOIN card_assignees AS a ON a.card_id = i.id
	JOIN tracker_vocabularies AS item_status ON item_status.id = i.status_id
	JOIN tracker_vocabularies AS task_status ON task_status.id = t.status_id
	LEFT JOIN columns AS col ON col.id = i.column_id
	WHERE i.item_type <> 'epic' AND col.board_id IS NULL
		AND i.deleted_at IS NULL AND t.deleted_at IS NULL
		AND COALESCE(item_status.category, '') NOT IN ('completed', 'canceled')
		AND COALESCE(task_status.category, '') NOT IN ('completed', 'canceled')
		AND p.deleted_at IS NULL AND p.time_estimates_enabled
		AND t.time_source = CASE WHEN i.parent_id IS NULL
			THEN 'assignees' ELSE 'subtasks' END
		AND NOT EXISTS (
			SELECT 1 FROM card_time_estimates AS e
			WHERE e.card_id = i.id AND e.user_id = a.user_id
		)
)`;

type Item = { id: number; parent: object | null };

/** Those (as `m`) of one Task, with its Subtasks', or of one Subtask. */
export const partsOfItem = ({ id, parent }: Item): RawBuilder<boolean> =>
	parent ? sql`m.card_id = ${id}` : sql`m.task_id = ${id}`;

export async function hasMissingParts(
	dbExec: DBExecutor,
	item: Item,
): Promise<boolean> {
	const { rows } = await sql`SELECT 1 FROM ${missingParts} AS m
		WHERE ${partsOfItem(item)} LIMIT 1`.execute(dbExec);
	return rows.length > 0;
}
