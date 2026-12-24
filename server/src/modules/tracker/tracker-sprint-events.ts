// #409: rows of a sprint's log that its start and end write. The database adds
// the others itself (`cards_log_sprint` in schema.sql).
import { sql } from "kysely";
import type { DBTransaction } from "../../db/kysely.js";
import type { TrackerSprintEvents } from "../../db/types-tracker.js";

/** Logs these Tasks of the sprint, in its order. The caller holds their rows. */
export async function logTasks(
	trx: DBTransaction,
	event: {
		sprintId: number;
		actorId: number;
		kind: TrackerSprintEvents["kind"];
		destinationName?: string | null;
	},
	cardIds: number[],
): Promise<void> {
	if (cardIds.length === 0) return;
	await sql`
		INSERT INTO tracker_sprint_events (sprint_id, card_id, key_number,
			workspace_name, title, kind, destination_name, actor_id)
		SELECT c.sprint_id, c.id, c.key_number, w.name, c.title, ${event.kind},
			${event.destinationName ?? null}, ${event.actorId}
		FROM cards AS c JOIN workspaces AS w ON w.id = c.workspace_id
		WHERE c.id = ANY(${cardIds}::int[]) AND c.sprint_id = ${event.sprintId}
		ORDER BY c.sprint_position, c.id`.execute(trx);
}
