// #472 (R0, R5): retire the column, delete the unchecked cards and move the
// checked ones, all in the caller's transaction.
import { sql } from "kysely";
import type { AuthUser } from "../../auth.js";
import { mapColumnSlots } from "../../core/column-status-map.js";
import type { DBTransaction } from "../../db/kysely.js";
import type { AttachmentPair } from "../../lib/attachment-storage.js";
import type { MappingCard } from "../../lib/column-mapping.js";
import type { CompletedAncestor } from "../../lib/completed-ancestors.js";
import type { HumanColumn } from "../../lib/helpers.js";
import { recordActivity } from "../../lib/helpers.js";
import { softDeleteCard } from "./card-soft-delete.js";
import type { ColumnDeletionPreview } from "./column-deletion-preview.js";
import {
	applyColumnMapping,
	MappingRefused,
	type MovedCard,
} from "./column-mapping-apply.js";

export type DeletionRefusal = {
	error: string;
	code: string;
	reason?: string;
	preview?: ColumnDeletionPreview;
	ancestors?: CompletedAncestor[];
};

export type { MovedCard };

type Input = {
	workspaceId: number;
	actor: AuthUser;
	column: HumanColumn;
	columns: readonly HumanColumn[];
	preview: ColumnDeletionPreview;
	moveCardIds: ReadonlySet<number>;
	destination: HumanColumn | undefined;
	/** The member's answer to the list of completed ancestors. */
	confirmedAncestors: { id: number; version: number }[] | undefined;
};

/** The checked cards, which all go to the one destination. */
function mappedCards(input: Input): MappingCard[] {
	const { destination, column, columns, preview, moveCardIds } = input;
	if (!destination) return [];
	const slots = mapColumnSlots(columns);
	const same = slots.get(column.id) === slots.get(destination.id);
	const to = {
		id: destination.id,
		title: destination.title,
		isDone: destination.is_done,
		wipLimit: destination.wip_limit,
	};
	return preview.cards
		.filter((card) => moveCardIds.has(card.id))
		.map((card) => ({ ...card, to, keepStatus: same || card.canceled }));
}

export async function applyColumnDeletion(trx: DBTransaction, input: Input) {
	const { workspaceId, actor, column, preview, moveCardIds } = input;
	// Retired first, so that no later step picks this column.
	await trx
		.updateTable("columns")
		.set({ retired_at: sql`now()` })
		.where("id", "=", column.id)
		.where("workspace_id", "=", workspaceId)
		.execute();

	const deleted: { cardId: number; key: string | null }[] = [];
	const attachmentPairs: AttachmentPair[] = [];
	for (const card of preview.cards) {
		if (moveCardIds.has(card.id)) continue;
		const gone = await softDeleteCard(trx, {
			workspaceId,
			actor,
			cardId: card.id,
		});
		if (!gone) continue;
		attachmentPairs.push(...gone.attachmentPairs);
		deleted.push({ cardId: card.id, key: card.key });
	}

	const { moved, reopened } = await applyColumnMapping(trx, {
		workspaceId,
		actor,
		cards: mappedCards(input),
		confirmed: input.confirmedAncestors,
		confirmation: "exact",
	}).catch((error: unknown) => {
		// The list to confirm comes with what the dialog is to show again.
		if (
			error instanceof MappingRefused &&
			error.body.code === "completed_ancestors"
		) {
			throw new MappingRefused({ ...error.body, preview });
		}
		throw error;
	});

	await recordActivity(trx, actor, workspaceId, "delete", {
		payload: { columnTitle: column.title },
	});
	return { title: column.title, moved, deleted, reopened, attachmentPairs };
}

export type AppliedDeletion = Awaited<ReturnType<typeof applyColumnDeletion>>;
