// #555: the timestamps behind flow metrics. Deleted Tasks stay in, so that past
// figures do not change with them.
import type { CardTimestamps } from "../core/metrics.js";
import { db } from "../db/kysely.js";

export async function readFlowTimeline(
	workspaceId: number,
): Promise<CardTimestamps[]> {
	const rows = await db
		.selectFrom("cards")
		.select(["created_at", "started_at", "done_at", "deleted_at"])
		.where("workspace_id", "=", workspaceId)
		.where("column_id", "is not", null)
		.where("item_type", "=", "task")
		.execute();
	return rows.map((r) => ({
		createdAt: r.created_at,
		startedAt: r.started_at,
		doneAt: r.done_at,
		absences: r.deleted_at ? [{ from: r.deleted_at, to: null }] : [],
	}));
}
