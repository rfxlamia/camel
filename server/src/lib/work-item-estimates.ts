// #410: the time estimate that work item reads carry.
import { sql } from "kysely";
import type { DBExecutor } from "../db/kysely.js";

/** `minutes` is null when nothing is known; `missing` counts what is unknown. */
export type EstimateFigures = { minutes: number | null; missing: number };

/**
 * Estimates by item id, only of items whose project uses them. A Subtask takes
 * the project of its Task.
 */
export async function loadEstimatesForItems(
	dbExec: DBExecutor,
	ids: number[],
): Promise<Map<number, EstimateFigures>> {
	if (ids.length === 0) return new Map();
	const { rows } = await sql<EstimateFigures & { id: number }>`
		SELECT c.id, total.minutes, total.missing
		FROM cards AS c
		LEFT JOIN cards AS par ON par.id = c.parent_id
		JOIN tracker_projects AS p
			ON p.id = COALESCE(par.project_id, c.project_id)
		CROSS JOIN LATERAL card_estimate(c.id) AS total
		WHERE c.id = ANY(${ids}::int[])
			AND p.time_estimates_enabled AND p.deleted_at IS NULL`.execute(dbExec);
	return new Map(rows.map(({ id, ...figures }) => [id, figures]));
}
