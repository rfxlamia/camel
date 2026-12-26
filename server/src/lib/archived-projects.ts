// #564: an archived project is live and read only. Lists, pickers and current
// figures leave its work out; what opens one item by its link does not.
import { type RawBuilder, type SqlBool, sql } from "kysely";
import type { DBTransaction } from "../db/kysely.js";

/**
 * Whether the card is work of an archived project; a Subtask is in the project
 * of its Task.
 */
export const isArchivedWork = (card: string): RawBuilder<boolean> =>
	sql`EXISTS (
	SELECT 1 FROM tracker_projects AS ap
	WHERE ap.archived_at IS NOT NULL AND ap.id = COALESCE(${sql.ref(`${card}.project_id`)},
		(SELECT ac.project_id FROM cards AS ac WHERE ac.id = ${sql.ref(`${card}.parent_id`)})))`;

export const notArchivedIn = (card: string) =>
	sql<SqlBool>`NOT ${isArchivedWork(card)}`;
/** For the lists, which select from `cards as c`. */
export const notArchived = notArchivedIn("c");

/**
 * Lets the rest of this transaction change archived work: only for a change of a
 * workspace column, which its hidden cards have to follow.
 */
export const allowArchivedWrites = (trx: DBTransaction) =>
	sql`SELECT set_config('camel.archived_write', 'on', true)`.execute(trx);
