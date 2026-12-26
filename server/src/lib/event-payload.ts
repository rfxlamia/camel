import { sql } from "kysely";

/**
 * For a Board deletion entry that names no card (written before #557): whether
 * its title may show. Its card is one of those deleted at the entry's time, which
 * a live row keeps in `old_deleted_at` or in its flow period. Titles tell several
 * apart. Each arm is its own indexed lookup.
 */
const oldDeletionShows = sql<boolean>`(
	SELECT (bool_or(r.deleted_at IS NULL) AND bool_and(r.deleted_at IS NULL))
		OR (bool_or(r.deleted_at IS NULL AND r.title = e.payload->>'cardTitle')
			AND NOT bool_or(r.deleted_at IS NOT NULL
				AND r.title = e.payload->>'cardTitle'))
	FROM cards r WHERE r.id IN (
		SELECT d.id FROM cards d
			WHERE d.workspace_id = e.workspace_id AND d.deleted_at = e.created_at
		UNION ALL SELECT d.id FROM cards d
			WHERE d.workspace_id = e.workspace_id AND d.old_deleted_at = e.created_at
		UNION ALL SELECT a.card_id FROM card_flow_absences a
			WHERE a.workspace_id = e.workspace_id AND a.left_at = e.created_at
	)
)`;

/**
 * The payload of `card_events AS e` without the titles of deleted cards (#555).
 * Stored rows keep them, so a restored card shows them again.
 *
 * The lookups by card id are scalar on purpose: as EXISTS, PostgreSQL hashed
 * them over every card in the database on each feed.
 */
export const eventPayload = sql<unknown>`(CASE
	WHEN jsonb_typeof(e.payload) <> 'object' THEN e.payload
	ELSE e.payload
		- CASE
			WHEN (SELECT d.deleted_at FROM cards d WHERE d.id = e.card_id) IS NOT NULL
				THEN ARRAY['cardTitle', 'title', 'previousTitle', 'issueUrl']
			WHEN e.card_id IS NULL AND e.event_type = 'delete' THEN CASE
				WHEN e.payload->>'cardId' IS NULL THEN
					CASE WHEN ${oldDeletionShows} THEN '{}'::text[] ELSE ARRAY['cardTitle'] END
				WHEN (SELECT r.id FROM cards r
					WHERE r.id = (e.payload->>'cardId')::int AND r.deleted_at IS NULL) IS NULL
					THEN ARRAY['cardTitle']
				ELSE '{}'::text[]
			END
			ELSE '{}'::text[]
		END
		- CASE
			WHEN e.payload->>'predecessorTitle' IS NOT NULL AND (
				SELECT p.id FROM cards p
				WHERE p.id = (e.payload->>'predecessorId')::int AND p.deleted_at IS NULL
			) IS NULL THEN ARRAY['predecessorTitle']
			ELSE '{}'::text[]
		END
END)`;
