// #555: the timestamps behind flow metrics. Past figures come from the card
// rows and from `card_flow_absences`, so they stay when a card is deleted,
// changes type or is destroyed.
import { sql } from "kysely";
import { type FlowRow, toFlowRecords } from "../core/flow-records.js";
import type { CardTimestamps } from "../core/metrics.js";
import { db } from "../db/kysely.js";

export async function readFlowTimeline(
	workspaceId: number,
	projectId?: number,
): Promise<CardTimestamps[]> {
	// One statement, so a change between two reads cannot drop or double a card.
	const { rows } = await sql<FlowRow>`
		SELECT id AS card_id, false AS period, created_at, started_at, done_at,
			deleted_at AS left_at, NULL::timestamptz AS returned_at,
			false AS reopened
		FROM cards
		WHERE workspace_id = ${workspaceId}
			${projectId === undefined ? sql`` : sql`AND project_id = ${projectId}`}
			AND column_id IS NOT NULL AND item_type = 'task'
		UNION ALL
		SELECT card_id, true, created_at, started_at, done_at, left_at,
			returned_at, reopened
		FROM card_flow_absences a
		WHERE workspace_id = ${workspaceId}
		${
			projectId === undefined
				? sql``
				: sql`AND (
			CASE WHEN EXISTS (SELECT 1 FROM cards c WHERE c.id = a.card_id)
			THEN (SELECT c.project_id FROM cards c WHERE c.id = a.card_id)
			ELSE (SELECT last_period.project_id FROM card_flow_absences last_period
				WHERE last_period.card_id = a.card_id AND last_period.workspace_id = a.workspace_id
				ORDER BY last_period.id DESC LIMIT 1)
			END
		) = ${projectId}`
		}
	`.execute(db);
	return toFlowRecords(rows);
}
