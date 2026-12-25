// #472 (R0, R5): retire the column, delete the unchecked cards and move the
// checked ones, all in the caller's transaction.
import { sql } from "kysely";
import type { AuthUser } from "../../auth.js";
import { mapColumnSlots } from "../../core/column-status-map.js";
import type { DBTransaction } from "../../db/kysely.js";
import type { AttachmentPair } from "../../lib/attachment-storage.js";
import type { HumanColumn } from "../../lib/helpers.js";
import { recordActivity } from "../../lib/helpers.js";
import { moveCard } from "./card-move.js";
import { softDeleteCard } from "./card-soft-delete.js";
import type { ColumnDeletionPreview } from "./column-deletion-preview.js";

/** Thrown to roll the whole deletion back; the answer is 409 with this body. */
export class DeletionRefused extends Error {
	constructor(readonly body: { error: string; code: string }) {
		super(body.code);
	}
}

export type MovedCard = {
	cardId: number;
	title: string;
	rebalanced: boolean;
	addedAssignee: number | null;
};

type Input = {
	workspaceId: number;
	actor: AuthUser;
	column: HumanColumn;
	columns: readonly HumanColumn[];
	preview: ColumnDeletionPreview;
	moveCardIds: ReadonlySet<number>;
	destination: HumanColumn | undefined;
};

/**
 * Moves the checked cards to the end of the destination in the column's order.
 * They go Subtasks first into Done and Tasks first elsewhere, so that the
 * database never sees an open Subtask under a completed Task on the way.
 */
async function moveChecked(
	trx: DBTransaction,
	input: Input,
	destination: HumanColumn,
): Promise<MovedCard[]> {
	const slots = mapColumnSlots(input.columns);
	const sameCategory = slots.get(input.column.id) === slots.get(destination.id);
	const checked = input.preview.cards.filter((card) =>
		input.moveCardIds.has(card.id),
	);
	const first = destination.is_done ? "subtask" : "task";
	const ordered = [
		...checked.filter((card) => card.type === first),
		...checked.filter((card) => card.type !== first),
	];
	const { n: before } = await trx
		.selectFrom("cards")
		.select(sql<number>`count(*)::int`.as("n"))
		.where("workspace_id", "=", input.workspaceId)
		.where("column_id", "=", destination.id)
		.where("deleted_at", "is", null)
		.executeTakeFirstOrThrow();

	const moved: MovedCard[] = [];
	const done = new Set<number>();
	for (const card of ordered) {
		const result = await moveCard(trx, {
			workspaceId: input.workspaceId,
			actor: input.actor,
			cardId: card.id,
			toColumnId: destination.id,
			// Behind the cards already there and the moved ones above it.
			index:
				before +
				checked.slice(0, checked.indexOf(card)).filter((c) => done.has(c.id))
					.length,
			version: undefined,
			withSubtasks: true,
			keepStatus: sameCategory || card.canceled,
		});
		if (result.kind === "wip") {
			throw new DeletionRefused({
				error: `"${destination.title}" holds at most ${destination.wip_limit} tasks. Nothing was changed.`,
				code: "wip_limit_reached",
			});
		}
		if (result.kind !== "ok") throw new Error(`move card: ${result.kind}`);
		done.add(card.id);
		moved.push({
			cardId: card.id,
			title: result.cardTitle,
			rebalanced: result.rebalanced,
			addedAssignee: result.addedSignableAssignee,
		});
	}
	return moved;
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

	const moved = input.destination
		? await moveChecked(trx, input, input.destination)
		: [];

	await recordActivity(trx, actor, workspaceId, "delete", {
		payload: { columnTitle: column.title },
	});
	return { title: column.title, moved, deleted, attachmentPairs };
}

export type AppliedDeletion = Awaited<ReturnType<typeof applyColumnDeletion>>;
