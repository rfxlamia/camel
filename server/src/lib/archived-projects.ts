// #564: an archived project is live and read only. Lists, pickers and current
// figures leave its work out; what opens one item by its link does not.
import { type SqlBool, sql } from "kysely";

/**
 * The card is not work of an archived project. Expects `cards as c`; a Subtask
 * is in the project of its Task.
 */
export const notArchived = sql<SqlBool>`NOT EXISTS (
	SELECT 1 FROM tracker_projects AS ap
	WHERE ap.archived_at IS NOT NULL AND ap.id = COALESCE(c.project_id,
		(SELECT ac.project_id FROM cards AS ac WHERE ac.id = c.parent_id)))`;
