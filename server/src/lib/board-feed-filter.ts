import { type SqlBool, sql } from "kysely";

// Visibility belongs to the event, even if the item has since moved.
export const excludeTrackerEvents = sql<SqlBool>`e.board_visible AND e.event_type NOT LIKE ${"tracker\\_%"} ESCAPE '\\'`;
