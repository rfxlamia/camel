// #409: the order of the Tasks in a sprint, or in "No sprint", on Planning.
import { sql } from "kysely";
import {
	neighborsAt,
	positionBetween,
	rebalance,
} from "../../core/position.js";
import type { DBTransaction } from "../../db/kysely.js";

type Group = { projectId: number; sprintId: number | null };
type Sibling = { id: number; key_number: number; position: number | null };

export const isOpen = sql<boolean>`NOT EXISTS (
	SELECT 1 FROM tracker_vocabularies AS st
	WHERE st.id = c.status_id AND st.category IN ('completed', 'canceled'))`;

/** The other Tasks Planning shows in this group, in its order. */
export async function loadSiblings(
	trx: DBTransaction,
	{ projectId, sprintId }: Group,
	excludeId: number,
): Promise<Sibling[]> {
	return trx
		.selectFrom("cards as c")
		.leftJoin("columns as col", "col.id", "c.column_id")
		.select([
			"c.id",
			sql<number>`c.key_number`.as("key_number"),
			"c.sprint_position as position",
		])
		.where("c.project_id", "=", projectId)
		.where("c.item_type", "=", "task")
		.where("c.deleted_at", "is", null)
		.where("col.board_id", "is", null)
		.where("c.id", "<>", excludeId)
		.$if(sprintId !== null, (qb) => qb.where("c.sprint_id", "=", sprintId))
		.$if(sprintId === null, (qb) =>
			qb.where("c.sprint_id", "is", null).where(isOpen),
		)
		.orderBy(sql`c.sprint_position NULLS LAST`)
		.orderBy("c.id")
		.execute();
}

/** Spreads the group evenly. The caller holds the project row. */
async function respace(
	trx: DBTransaction,
	{ projectId, sprintId }: Group,
	siblings: Sibling[],
): Promise<number[]> {
	const ids = siblings.map((sibling) => sibling.id);
	const fresh = rebalance(ids.length);
	await trx
		.selectFrom("cards")
		.select("id")
		.where("id", "in", ids)
		.orderBy("id")
		// Another writer may hold one of them and want the next.
		.forNoKeyUpdate()
		.noWait()
		.execute();
	// A Task that left the group in the meantime keeps its place elsewhere.
	await sql`UPDATE cards SET sprint_position = place.position
		FROM unnest(${ids}::int[], ${fresh}::float8[]) AS place(id, position)
		WHERE cards.id = place.id AND cards.deleted_at IS NULL
			AND cards.project_id = ${projectId}
			AND cards.sprint_id IS NOT DISTINCT FROM ${sprintId}::int`.execute(trx);
	return fresh;
}

export async function positionAt(
	trx: DBTransaction,
	group: Group,
	siblings: Sibling[],
	index: number,
): Promise<{ position: number; rebalanced: boolean }> {
	const before = siblings[index - 1];
	// Tasks without a position come last, so nothing can follow one of them yet.
	if (before?.position !== null) {
		try {
			const position = positionBetween(
				before?.position ?? null,
				siblings[index]?.position ?? null,
			);
			return { position, rebalanced: false };
		} catch (error) {
			if (!(error instanceof RangeError)) throw error;
		}
	}
	const next = neighborsAt(await respace(trx, group, siblings), index);
	return {
		position: positionBetween(next.before, next.after),
		rebalanced: true,
	};
}
