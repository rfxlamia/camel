// #410: whether somebody can be asked for a part of a Task or Subtask.
import { type RawBuilder, sql } from "kysely";
import type { DBExecutor } from "../../db/kysely.js";
import { missingParts } from "../../lib/missing-estimates.js";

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
