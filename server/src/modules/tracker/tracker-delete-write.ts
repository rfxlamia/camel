// #557: moves cards to Trash inside one transaction, so they form one group.
import { sql } from "kysely";
import type { AuthUser } from "../../auth.js";
import type { DBTransaction } from "../../db/kysely.js";
import { recordActivity } from "../../lib/helpers.js";
import { recordTrackerItemActivity } from "../../lib/tracker-item-activity.js";
import { softDeleteCard } from "../board/index.js";
import type { Card, ItemType, Names } from "./tracker-convert-read.js";

export type Removed = {
	id: number;
	key: string;
	type: ItemType;
	placed: boolean;
	parentId: number | null;
};

const markDeleted = (trx: DBTransaction, id: number) =>
	trx
		.updateTable("cards")
		.set({ deleted_at: sql`now()`, updated_at: sql`now()` })
		.where("id", "=", id)
		.execute();

/**
 * Deletes the locked live cards, in this order: a Task only goes after its
 * Subtasks. The caller has set the sprint log actor.
 */
export async function removeCards(
	trx: DBTransaction,
	input: {
		workspaceId: number;
		actor: AuthUser;
		names: Names;
		cards: Card[];
	},
): Promise<Removed[]> {
	const { workspaceId, actor, names } = input;
	const removed: Removed[] = [];
	for (const card of input.cards) {
		const key = names.key(card);
		if (card.item_type === "epic") {
			await markDeleted(trx, card.id);
			await recordActivity(trx, actor, workspaceId, "tracker_epic_deleted", {
				cardId: card.id,
				payload: { title: card.title, key, projectId: card.project_id },
			});
		} else if (card.column_id !== null) {
			await softDeleteCard(trx, { workspaceId, actor, cardId: card.id });
		} else {
			await markDeleted(trx, card.id);
			await recordTrackerItemActivity(
				trx,
				actor,
				workspaceId,
				"tracker_item_deleted",
				{ cardId: card.id, payload: { title: card.title } },
			);
		}
		removed.push({
			id: card.id,
			key,
			type: card.item_type,
			placed: card.column_id !== null,
			parentId: card.parent_id,
		});
	}
	return removed;
}
