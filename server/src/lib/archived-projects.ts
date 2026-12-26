// #564: an archived project is live and read only. Lists, pickers and current
// figures leave its work out; what opens one item by its link does not.
import { type RawBuilder, type SqlBool, sql } from "kysely";

/**
 * Whether the card is work of an archived project; a Subtask is in the project
 * of its Task.
 */
export const isArchivedWork = (card: string): RawBuilder<boolean> =>
	sql`EXISTS (
	SELECT 1 FROM tracker_projects AS ap
	WHERE ap.archived_at IS NOT NULL AND ap.id = COALESCE(${sql.ref(`${card}.project_id`)},
		(SELECT ac.project_id FROM cards AS ac WHERE ac.id = ${sql.ref(`${card}.parent_id`)})))`;

/** For the lists, which select from `cards as c`. */
export const notArchived = sql<SqlBool>`NOT ${isArchivedWork("c")}`;
