// #472: a deleted column is retired, so that history keeps naming it. Its row
// is never removed, because card_events would go with it.
import { sql } from "kysely";
import type { AuthUser } from "../../auth.js";
import { formatCardKey } from "../../core/tracker-key.js";
import type { DBTransaction } from "../../db/kysely.js";
import type { AttachmentPair } from "../../lib/attachment-storage.js";
import { softDeleteCard } from "./card-soft-delete.js";

/** A card that its column took along. */
export type DeletedCardEvent = {
	type: "card.deleted";
	cardId: number;
	payload: { key?: string };
};

/**
 * Soft-deletes the live cards of the column and retires it. The caller holds
 * the workspace and column locks and has set the sprint log actor.
 */
export async function retireColumn(
	trx: DBTransaction,
	input: { workspaceId: number; columnId: number; actor: AuthUser },
): Promise<{
	title: string;
	cardEvents: DeletedCardEvent[];
	attachmentPairs: AttachmentPair[];
}> {
	const cards = await trx
		.selectFrom("cards as c")
		.innerJoin("workspaces as w", "w.id", "c.workspace_id")
		.select(["c.id", "c.key_number", "w.name"])
		.where("c.workspace_id", "=", input.workspaceId)
		.where("c.column_id", "=", input.columnId)
		.where("c.deleted_at", "is", null)
		.orderBy("c.id")
		.forUpdate("c")
		.execute();

	const cardEvents: DeletedCardEvent[] = [];
	const attachmentPairs: AttachmentPair[] = [];
	for (const card of cards) {
		const deleted = await softDeleteCard(trx, {
			workspaceId: input.workspaceId,
			actor: input.actor,
			cardId: card.id,
		});
		if (!deleted) continue;
		attachmentPairs.push(...deleted.attachmentPairs);
		const key = formatCardKey(card.name, card.key_number);
		cardEvents.push({
			type: "card.deleted",
			cardId: card.id,
			payload: key === null ? {} : { key },
		});
	}

	const column = await trx
		.updateTable("columns")
		.set({ retired_at: sql`now()` })
		.where("id", "=", input.columnId)
		.where("workspace_id", "=", input.workspaceId)
		.where("board_id", "is", null)
		.returning("title")
		.executeTakeFirstOrThrow();
	return { title: column.title, cardEvents, attachmentPairs };
}
