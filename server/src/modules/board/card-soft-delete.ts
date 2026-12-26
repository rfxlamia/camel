// The deletion of one board card, shared by the card and column routes.
import { sql } from "kysely";
import type { AuthUser } from "../../auth.js";
import type { DBTransaction } from "../../db/kysely.js";
import { domainBus, EVENTS } from "../../events.js";
import { recordActivity } from "../../lib/helpers.js";

/**
 * Soft-deletes a live card inside the caller's transaction, which must have
 * locked it and set the sprint log actor. Its attachments stay while it is in
 * Trash (#557). Returns false when the card is already gone.
 */
export async function softDeleteCard(
	trx: DBTransaction,
	input: { workspaceId: number; actor: AuthUser; cardId: number },
): Promise<boolean> {
	const row = await trx
		.updateTable("cards")
		.set({ deleted_at: sql`now()` })
		.where("id", "=", input.cardId)
		.where("workspace_id", "=", input.workspaceId)
		.where("deleted_at", "is", null)
		.returning(["title", "column_id"])
		.executeTakeFirst();
	if (!row) return false;

	// The card is named in the payload: `card_id` would add the entry to other
	// readers and remove it with the row.
	await recordActivity(trx, input.actor, input.workspaceId, "delete", {
		fromColumnId: row.column_id,
		payload: { cardTitle: row.title, cardId: input.cardId },
	});
	return true;
}

/** Call after the commit, so that notifications of the card are marked. */
export function announceCardDeleted(input: {
	workspaceId: number;
	actor: AuthUser;
	cardId: number;
}): void {
	domainBus.emit(EVENTS.CARD_DELETED, {
		type: EVENTS.CARD_DELETED,
		workspaceId: input.workspaceId,
		actorId: input.actor.id,
		payload: { cardId: input.cardId },
	});
}
