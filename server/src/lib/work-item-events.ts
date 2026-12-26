import { sql } from "kysely";
import type { DBExecutor } from "../db/kysely.js";
import { db } from "../db/kysely.js";
import {
	toCardTrackerEvent,
	toTrackerEvent,
} from "./work-item-event-mappers.js";
import { findWorkItemByKeyNumber } from "./work-item-response.js";

export { toCardTrackerEvent, toTrackerEvent };

export type WorkItemEvent = {
	id: number;
	eventType: string;
	trackerItemId: number | null;
	title: string | null;
	payload: unknown;
	actor: { username: string; displayName: string | null } | null;
	createdAt: string;
};

export type UnifiedActivityEvent = {
	/** Stable key for React lists — scoped per source table. */
	eventKey: string;
	id: number;
	source: "board" | "tracker";
	eventType: string;
	title: string | null;
	payload: unknown;
	actor: { username: string; displayName: string | null } | null;
	createdAt: string;
};

/**
 * The payload of `card_events AS e` without the titles of deleted cards (#555).
 * Stored rows keep them, so a restored card shows them again.
 *
 * The two lookups by card id are scalar on purpose: as EXISTS, PostgreSQL
 * hashed them over every card in the database on each feed. Keep the absence
 * check as NOT EXISTS; by card key it is far slower.
 */
export const eventPayload = sql<unknown>`(CASE
	WHEN jsonb_typeof(e.payload) <> 'object' THEN e.payload
	ELSE e.payload
		- CASE
			WHEN (SELECT d.deleted_at FROM cards d WHERE d.id = e.card_id) IS NOT NULL
				THEN ARRAY['cardTitle', 'title', 'previousTitle', 'issueUrl']
			-- The Board's deletion entry names no card. It shares its time with the
			-- deletion, which the card's period keeps after a restore.
			WHEN e.card_id IS NULL AND e.event_type = 'delete' AND NOT EXISTS (
				SELECT 1 FROM card_flow_absences a
				JOIN cards r ON r.id = a.card_id AND r.deleted_at IS NULL
				WHERE a.workspace_id = e.workspace_id AND a.left_at = e.created_at
			) THEN ARRAY['cardTitle']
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

/**
 * A column of the first conversion after the entry `e` (#556), null when the
 * card was not converted since. That record says what the entry was.
 */
const atConversion = <T>(column: "was_placed" | "board_until") =>
	sql<T | null>`(SELECT v.${sql.ref(column)} FROM card_conversions v
		WHERE v.card_id = e.card_id AND v.last_event_id >= e.id
		ORDER BY v.last_event_id, v.id LIMIT 1)`;

function cardEventSelect(executor: DBExecutor = db) {
	return executor
		.selectFrom("card_events as e")
		.leftJoin("users as u", "u.id", "e.actor_id")
		.leftJoin("cards as c", (join) =>
			join.onRef("c.id", "=", "e.card_id").on("c.deleted_at", "is", null),
		)
		.leftJoin("columns as fc", "fc.id", "e.from_column_id")
		.leftJoin("columns as tc", "tc.id", "e.to_column_id")
		.select([
			"e.id",
			"e.event_type",
			eventPayload.as("payload"),
			"e.created_at",
			"e.card_id",
			"u.username",
			"u.display_name",
			"c.title as current_card_title",
			"fc.title as from_column_title",
			"tc.title as to_column_title",
			atConversion<boolean>("was_placed").as("was_placed"),
		]);
}

export async function getWorkItemEvents(
	executor: DBExecutor,
	workspaceId: number,
	keyNumber: number,
): Promise<WorkItemEvent[] | null> {
	const item = await findWorkItemByKeyNumber(executor, workspaceId, keyNumber);
	if (!item) return null;

	const rows = await cardEventSelect(executor)
		.where("e.card_id", "=", item.id)
		.where("e.workspace_id", "=", workspaceId)
		.orderBy("e.created_at", "desc")
		.orderBy("e.id", "desc")
		.execute();
	return rows.map((e) =>
		(e.was_placed ?? item.column_id != null)
			? toCardTrackerEvent(e)
			: toTrackerEvent({
					...e,
					tracker_item_id: e.card_id,
					current_item_title: e.current_card_title,
				}),
	);
}

function toUnifiedCardActivity(e: {
	id: number;
	event_type: string;
	payload: unknown;
	created_at: Date;
	username: string | null;
	display_name: string | null;
	current_card_title: string | null;
	from_column_title: string | null;
	to_column_title: string | null;
}): UnifiedActivityEvent {
	const adapted = toCardTrackerEvent({
		...e,
		card_id: null,
	});
	return {
		eventKey: `board:${adapted.id}`,
		id: adapted.id,
		source: "board",
		eventType: adapted.eventType,
		title: adapted.title,
		payload: adapted.payload,
		actor: adapted.actor,
		createdAt: adapted.createdAt,
	};
}

function toUnifiedTrackerActivity(e: {
	id: number;
	event_type: string;
	payload: unknown;
	created_at: Date;
	username: string | null;
	display_name: string | null;
	current_item_title: string | null;
}): UnifiedActivityEvent {
	const adapted = toTrackerEvent({
		...e,
		tracker_item_id: null,
	});
	return {
		eventKey: `tracker:${adapted.id}`,
		id: adapted.id,
		source: "tracker",
		eventType: adapted.eventType,
		title: adapted.title,
		payload: adapted.payload,
		actor: adapted.actor,
		createdAt: adapted.createdAt,
	};
}

type UnifiedActivityRow = {
	source: "board" | "tracker";
	id: number;
	event_type: string;
	payload: unknown;
	created_at: Date;
	username: string | null;
	display_name: string | null;
	current_title: string | null;
	from_column_title: string | null;
	to_column_title: string | null;
};

function toUnifiedActivity(row: UnifiedActivityRow): UnifiedActivityEvent {
	if (row.source === "board") {
		return toUnifiedCardActivity({
			...row,
			current_card_title: row.current_title,
		});
	}
	return toUnifiedTrackerActivity({
		...row,
		current_item_title: row.current_title,
	});
}

export async function getUnifiedWorkspaceActivity(
	workspaceId: number,
	limit: number,
): Promise<UnifiedActivityEvent[]> {
	// One table: source is "tracker" for item-less events and column-less items,
	// otherwise "board". A deleted card keeps its source, and so does a card that
	// left the board later: `card_flow_absences` says it was on it then (#555).
	// An entry from before a conversion reads as it did then (#556). The title of a deleted card stays hidden.
	const result = await sql<UnifiedActivityRow>`
		SELECT
			CASE COALESCE(
					-- True or false only when the card was converted since.
					${atConversion("was_placed")} OR COALESCE(
						e.created_at <= ${atConversion("board_until")}, false
					),
					c.column_id IS NOT NULL OR EXISTS (
						SELECT 1 FROM card_flow_absences a
						WHERE a.card_id = e.card_id AND e.created_at <= a.left_at
					)
				)
				WHEN true THEN 'board' ELSE 'tracker' END AS source,
			e.id,
			e.event_type,
			${eventPayload} AS payload,
			e.created_at,
			u.username,
			u.display_name,
			CASE WHEN c.deleted_at IS NULL THEN c.title END AS current_title,
			fc.title AS from_column_title,
			tc.title AS to_column_title
		FROM card_events e
		LEFT JOIN users u ON u.id = e.actor_id
		LEFT JOIN cards c ON c.id = e.card_id
		LEFT JOIN columns fc ON fc.id = e.from_column_id
		LEFT JOIN columns tc ON tc.id = e.to_column_id
		WHERE e.workspace_id = ${workspaceId}
			AND (e.card_id IS NOT NULL OR e.event_type LIKE 'tracker\\_%' ESCAPE '\\')
		ORDER BY e.created_at DESC, e.id DESC
		LIMIT ${limit}
	`.execute(db);

	return result.rows.map(toUnifiedActivity);
}
