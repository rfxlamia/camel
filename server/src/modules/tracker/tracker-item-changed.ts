// Activity and live event of one change to an item that may or may not be on
// the Board. Board visibility is recorded at write time.
import type { AuthUser } from "../../auth.js";
import type { DBTransaction } from "../../db/kysely.js";
import { recordActivity } from "../../lib/helpers.js";
import { recordTrackerItemActivity } from "../../lib/tracker-item-activity.js";
import { publishEvent } from "../../realtime.js";

export async function recordItemUpdate(
	trx: DBTransaction,
	actor: AuthUser,
	workspaceId: number,
	card: { id: number; title: string; column_id: number | null },
	payload: Record<string, unknown>,
): Promise<void> {
	if (card.column_id !== null) {
		await recordActivity(trx, actor, workspaceId, "update", {
			cardId: card.id,
			payload: { cardTitle: card.title, ...payload },
		});
		return;
	}
	await recordTrackerItemActivity(trx, actor, workspaceId, "update", {
		cardId: card.id,
		payload: { title: card.title, ...payload },
	});
}

/** Call after the change is committed. */
export async function publishItemUpdate(
	workspaceId: number,
	actor: AuthUser,
	cardId: number,
	payload: { key: string; rebalanced?: boolean },
): Promise<void> {
	await publishEvent(workspaceId, {
		type: "card.updated",
		cardId,
		actor,
		payload,
	});
}
