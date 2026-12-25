// #555: the timestamps behind flow metrics. Past figures come from the card
// rows and from `card_flow_absences`, so they stay when a card is deleted,
// changes type or is destroyed.
import { sql } from "kysely";
import { type FlowRow, toFlowRecords } from "../core/flow-records.js";
import type { CardTimestamps } from "../core/metrics.js";
import { db } from "../db/kysely.js";

export async function readFlowTimeline(
	workspaceId: number,
): Promise<CardTimestamps[]> {
	// One statement, so a change between two reads cannot drop or double a card.
	const { rows } = await sql<FlowRow>`
		SELECT id AS card_id, false AS period, created_at, started_at, done_at,
			deleted_at AS left_at, NULL::timestamptz AS returned_at,
			false AS reopened
		FROM cards
		WHERE workspace_id = ${workspaceId}
			AND column_id IS NOT NULL AND item_type = 'task'
		UNION ALL
		SELECT card_id, true, created_at, started_at, done_at, left_at,
			returned_at, reopened
		FROM card_flow_absences
		WHERE workspace_id = ${workspaceId}
	`.execute(db);
	return toFlowRecords(rows);
}
