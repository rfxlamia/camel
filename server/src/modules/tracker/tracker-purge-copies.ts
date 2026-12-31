// #559: the places that keep a copy of a card's title or comment text.
import { type RawBuilder, sql } from "kysely";
import type { DBTransaction } from "../../db/kysely.js";
import { PURGED_TITLE } from "./tracker-purge-title.js";

const inWorkspaces = (ids: number[]) =>
	sql`workspace_id IN (SELECT workspace_id FROM cards WHERE id = ANY(${ids}::int[]))`;
const asText = (ids: number[]) => sql`ANY(${ids}::int[]::text[])`;

/** Activity entries of these cards that hold a title or a ticket URL. */
const ownEntries = (ids: number[]) => sql`
	(e.card_id, e.workspace_id) IN
		(SELECT id, workspace_id FROM cards WHERE id = ANY(${ids}::int[]))
	AND e.payload ?| array['cardTitle', 'title', 'previousTitle', 'issueUrl']`;

/** These also hold a title, so the dry run counts them as `ownEntries`. */
const epicReasons = (ids: number[]) => sql`
	(e.card_id, e.workspace_id) IN
		(SELECT id, workspace_id FROM cards WHERE id = ANY(${ids}::int[]))
	AND e.event_type = 'tracker_epic_updated' AND e.payload ? 'reason'`;

/** Board deletions since #557 name their card in the payload only. */
const deletionEntries = (ids: number[]) => sql`
	e.${inWorkspaces(ids)} AND e.card_id IS NULL AND e.event_type = 'delete'
	AND e.payload->>'cardId' = ${asText(ids)} AND e.payload ? 'cardTitle'`;

/** Entries of other cards that name one of these as their predecessor. */
const predecessorEntries = (ids: number[]) => sql`
	e.${inWorkspaces(ids)} AND e.payload->>'predecessorId' = ${asText(ids)}
	AND e.payload ? 'predecessorTitle'`;

/**
 * Board deletions from before #557 name no card: they belong to one of those
 * deleted at their time (lib/event-payload.ts). An entry goes when a purged card
 * of that time has its title, or no card that keeps its content has it, so that
 * no entry starts to show a title once the purged card is renamed.
 */
const oldEntries = (ids: number[]) => sql`
	e.card_id IS NULL AND e.event_type = 'delete'
	AND e.payload->>'cardId' IS NULL AND e.payload ? 'cardTitle'
	AND (e.workspace_id, e.created_at) IN (SELECT workspace_id, at FROM mine)
	AND (
		(e.workspace_id, e.created_at, e.payload->>'cardTitle')
			IN (SELECT workspace_id, at, title FROM mine)
		OR NOT EXISTS (
			SELECT 1 FROM cards AS d
			WHERE d.workspace_id = e.workspace_id AND d.purged_at IS NULL
				AND d.id <> ALL(${ids}::int[])
				AND d.title = e.payload->>'cardTitle'
				AND (d.deleted_at = e.created_at OR d.old_deleted_at = e.created_at
					OR EXISTS (SELECT 1 FROM card_flow_absences AS a
						WHERE a.card_id = d.id AND a.left_at = e.created_at))
		)
	)`;

/** The times these cards were deleted at, with their titles. */
const mine = (ids: number[]) => sql`
	WITH mine AS (
		SELECT c.workspace_id, c.title, t.at FROM cards AS c
		CROSS JOIN LATERAL (
			SELECT c.deleted_at AS at UNION SELECT c.old_deleted_at
			UNION SELECT a.left_at FROM card_flow_absences AS a WHERE a.card_id = c.id
		) AS t
		WHERE c.id = ANY(${ids}::int[]) AND t.at IS NOT NULL
	)`;

/**
 * Before 2026-07-02 a Board deletion and its entry were two statements, so the
 * entry is a moment later than the card's time and no card is at its own time.
 * Readers never see such a title (lib/event-payload.ts).
 */
const lateEntries = (ids: number[]) => sql`
	e.card_id IS NULL AND e.event_type = 'delete'
	AND e.payload->>'cardId' IS NULL AND e.payload ? 'cardTitle'
	AND EXISTS (
		SELECT 1 FROM mine AS m
		WHERE m.workspace_id = e.workspace_id AND m.title = e.payload->>'cardTitle'
			AND e.created_at > m.at
			AND e.created_at <= m.at + interval '1 minute'
	)
	AND NOT EXISTS (
		SELECT 1 FROM cards AS d
		WHERE d.workspace_id = e.workspace_id
			AND (d.deleted_at = e.created_at OR d.old_deleted_at = e.created_at
				OR EXISTS (SELECT 1 FROM card_flow_absences AS a
					WHERE a.card_id = d.id AND a.left_at = e.created_at))
	)`;

const strip = (keys: RawBuilder<unknown>, where: RawBuilder<unknown>) =>
	sql`UPDATE card_events AS e SET payload = e.payload - ${keys} WHERE ${where}`;

/** Activity, notifications and the sprint log; before the cards are blanked. */
export async function removeCopies(
	trx: DBTransaction,
	ids: number[],
): Promise<void> {
	await sql`${mine(ids)} ${strip(sql`'cardTitle'::text`, oldEntries(ids))}`.execute(
		trx,
	);
	await sql`${mine(ids)} ${strip(sql`'cardTitle'::text`, lateEntries(ids))}`.execute(
		trx,
	);
	await strip(
		sql`array['cardTitle', 'title', 'previousTitle', 'issueUrl']`,
		ownEntries(ids),
	).execute(trx);
	await strip(sql`'reason'::text`, epicReasons(ids)).execute(trx);
	await strip(sql`'cardTitle'::text`, deletionEntries(ids)).execute(trx);
	await strip(sql`'predecessorTitle'::text`, predecessorEntries(ids)).execute(
		trx,
	);
	await sql`
		UPDATE notifications
		SET title = ${PURGED_TITLE}, body = NULL, source_deleted = TRUE
		WHERE card_id = ANY(${ids}::int[])`.execute(trx);
	await sql`
		UPDATE tracker_sprint_events SET title = ${PURGED_TITLE}
		WHERE card_id = ANY(${ids}::int[]) AND title <> ${PURGED_TITLE}`.execute(
		trx,
	);
}

/** Baselines that still carry a title of one of these Tasks. */
const baselines = (ids: number[]) => sql`
	b.project_id IN (SELECT id FROM tracker_projects WHERE ${inWorkspaces(ids)})
	AND EXISTS (
		SELECT 1 FROM jsonb_array_elements(b.snapshot->'tasks') AS t(task)
		WHERE (t.task->>'id')::int = ANY(${ids}::int[])
			AND t.task->>'title' <> ${PURGED_TITLE}
	)`;

/** Once `purged_at` is set: the database allows only this change. */
export async function removeFromBaselines(
	trx: DBTransaction,
	ids: number[],
): Promise<void> {
	await sql`
		UPDATE tracker_baselines AS b
		SET snapshot = tracker_baseline_purged(b.snapshot)
		WHERE ${baselines(ids)}`.execute(trx);
}

/** What the statements above would change, for the dry run. */
export async function countCopies(trx: DBTransaction, ids: number[]) {
	const { rows } = await sql<{
		activityEntries: number;
		notifications: number;
		sprintEntries: number;
		baselines: number;
	}>`
		${mine(ids)}
		SELECT
			(SELECT count(*)::int FROM card_events AS e
				WHERE (${ownEntries(ids)}) OR (${deletionEntries(ids)})
					OR (${predecessorEntries(ids)}) OR (${oldEntries(ids)})
					OR (${lateEntries(ids)}))
				AS "activityEntries",
			(SELECT count(*)::int FROM notifications
				WHERE card_id = ANY(${ids}::int[])) AS "notifications",
			(SELECT count(*)::int FROM tracker_sprint_events
				WHERE card_id = ANY(${ids}::int[]) AND title <> ${PURGED_TITLE})
				AS "sprintEntries",
			(SELECT count(*)::int FROM tracker_baselines AS b
				WHERE ${baselines(ids)}) AS "baselines"`.execute(trx);
	return rows[0];
}
