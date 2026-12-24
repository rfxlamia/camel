// #410: on the deadline of a request, reminds whoever has not answered it.
import { sql } from "kysely";
import { db } from "../../db/kysely.js";
import { logger } from "../../lib/logger.js";
import { missingParts } from "../../lib/missing-estimates.js";
import { pushNotificationToUser } from "./sse.js";

type Row = Record<string, unknown> & { user_id: number; workspace_id: number };

/**
 * Marks the requests that are due by the workspace's calendar, and writes one
 * notification per person and project. Without a limit on the hour, so a server
 * that was down when the day began still reminds. Of several servers one works.
 */
const remindDue = (now: Date) =>
	db.transaction().execute(async (trx) => {
		const { rows: locks } = await sql<{ mine: boolean }>`
			SELECT pg_try_advisory_xact_lock(
				hashtextextended('estimate-reminders', 0)) AS mine`.execute(trx);
		if (!locks[0].mine) return [];
		// What decides about the request itself stands in the UPDATE, so that one
		// that is answered or moved right now is checked again.
		const { rows } = await sql<Row>`
			WITH today AS (
				SELECT w.id AS workspace_id, COALESCE(ws.timezone, 'UTC') AS zone,
					(${now}::timestamptz
						AT TIME ZONE COALESCE(ws.timezone, 'UTC'))::date AS day
				FROM workspaces AS w
				LEFT JOIN workspace_settings AS ws ON ws.workspace_id = w.id
			), due AS (
				UPDATE card_estimate_requests AS r SET reminded_on = today.day
				FROM ${missingParts} AS m
				JOIN today ON today.workspace_id = m.workspace_id
				WHERE m.card_id = r.card_id AND m.user_id = r.user_id
					AND r.answered_at IS NULL AND r.due_date = today.day
					AND r.reminded_on IS DISTINCT FROM today.day
				RETURNING r.user_id, m.project_id, today.*
			)
			INSERT INTO notifications
				(user_id, workspace_id, type, title, body, project_id, created_at)
			SELECT due.user_id, due.workspace_id, 'estimate_reminder',
				CASE WHEN count(*) = 1 THEN 'Your estimate is due today'
					ELSE count(*) || ' estimates are due today' END,
				p.name, p.id, ${now}
			FROM due
			JOIN tracker_projects AS p ON p.id = due.project_id
			WHERE NOT EXISTS (
				SELECT 1 FROM notifications AS n
				WHERE n.user_id = due.user_id AND n.project_id = due.project_id
					AND n.type = 'estimate_reminder'
					AND (n.created_at AT TIME ZONE due.zone)::date = due.day
			)
			GROUP BY due.user_id, due.workspace_id, p.id
			RETURNING *`.execute(trx);
		return rows;
	});

/** Runs every minute; a run that fails is made up for by the next one. */
export async function runEstimateReminders(now = new Date()): Promise<void> {
	try {
		for (const row of await remindDue(now)) {
			pushNotificationToUser(row.user_id, row.workspace_id, row);
		}
	} catch (err) {
		logger.error({ err }, "Failed to remind about estimates");
	}
}
