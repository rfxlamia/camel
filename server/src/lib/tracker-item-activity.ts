import type { AuthUser } from "../auth.js";
import type { DBTransaction } from "../db/kysely.js";
import { recordActivity } from "./helpers.js";

export type TrackerItemEventType = "create" | "update" | "delete";

/** Keep off-board changes out of Board feeds even after a conversion. */
export async function recordTrackerItemActivity(
	dbExec: DBTransaction,
	actor: AuthUser,
	workspaceId: number,
	eventType: TrackerItemEventType,
	opts: { cardId: number; payload?: Record<string, unknown> },
): Promise<void> {
	await recordActivity(dbExec, actor, workspaceId, eventType, {
		...opts,
		boardVisible: false,
	});
}
