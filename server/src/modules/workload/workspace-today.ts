import { sql } from "kysely";
import type { DBExecutor } from "../../db/kysely.js";
import type { IsoDate } from "./capacity.js";

/** The calendar day at `now` in the workspace's time zone (UTC when unset). */
export async function workspaceToday(
	executor: DBExecutor,
	workspaceId: number,
	now: Date,
): Promise<IsoDate> {
	const { rows } = await sql<{ today: string }>`
		SELECT to_char(${now}::timestamptz AT TIME ZONE COALESCE(
			(SELECT timezone FROM workspace_settings
			 WHERE workspace_id = ${workspaceId}), 'UTC'), 'YYYY-MM-DD') AS today
	`.execute(executor);
	return rows[0].today;
}
