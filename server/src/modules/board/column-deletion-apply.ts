// #472 (R0, R5): retire the column, delete the unchecked cards and move the
// checked ones, all in the caller's transaction.
import { sql } from "kysely";
import type { AuthUser } from "../../auth.js";
import { mapColumnSlots } from "../../core/column-status-map.js";
import type { DBTransaction } from "../../db/kysely.js";
import type { AttachmentPair } from "../../lib/attachment-storage.js";
import type { CompletedAncestor } from "../../lib/completed-ancestors.js";
import type { HumanColumn } from "../../lib/helpers.js";
import { recordActivity } from "../../lib/helpers.js";
import { moveCard } from "./card-move.js";
import { softDeleteCard } from "./card-soft-delete.js";
import {
	readOpenedAncestors,
	reopenAll,
	sameAsConfirmed,
} from "./column-deletion-ancestors.js";
import type { ColumnDeletionPreview } from "./column-deletion-preview.js";

export type DeletionRefusal = {
	error: string;
	code: string;
	reason?: string;
	preview?: ColumnDeletionPreview;
	ancestors?: CompletedAncestor[];
};

/** Thrown to roll the whole deletion back; the answer is 409 with this body. */
export class DeletionRefused extends Error {
	constructor(readonly body: DeletionRefusal) {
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
	/** The member's answer to the list of completed ancestors. */
	confirmedAncestors: { id: number; version: number }[] | undefined;
};

/** Another category changes the status; a canceled card keeps it (R0). */
function keepsStatus(input: Input, destination: HumanColumn) {
	const slots = mapColumnSlots(input.columns);
	const same = slots.get(input.column.id) === slots.get(destination.id);
	return (card: ColumnDeletionPreview["cards"][number]) =>
		same || card.canceled;
}

/** Reopens what the moves open, if the member confirmed exactly that. */
async function reopenOpened(trx: DBTransaction, input: Input) {
	const { destination, preview, moveCardIds, workspaceId, actor } = input;
	const keeps = destination && keepsStatus(input, destination);
	const opening =
		destination && keeps && !destination.is_done
			? preview.cards.filter((card) => moveCardIds.has(card.id) && !keeps(card))
			: [];
	const found = await readOpenedAncestors(
		trx,
		workspaceId,
		opening.map((card) => card.id),
	);
	const ancestors = found.map(({ ancestor }) => ancestor);
	const confirmed = input.confirmedAncestors;
	const asked = confirmed
		? !sameAsConfirmed(ancestors, confirmed)
		: ancestors.length > 0;
	if (asked) {
		throw new DeletionRefused({
			error: "This change also reopens completed work. Confirm it first.",
			code: "completed_ancestors",
			ancestors,
			preview,
		});
	}
	return reopenAll(trx, { workspaceId, actor }, found);
}

/** A Task cannot complete over a Subtask that the deletion does not complete. */
async function refuseOpenSubtasks(
	trx: DBTransaction,
	input: Input,
	destination: HumanColumn,
) {
	const completing = input.preview.cards.filter(
		(card) =>
			card.type === "task" && !card.canceled && input.moveCardIds.has(card.id),
	);
	if (!destination.is_done || completing.length === 0) return;
	const open = await trx
		.selectFrom("cards as sub")
		.leftJoin("tracker_vocabularies as st", "st.id", "sub.status_id")
		.select("sub.parent_id")
		.where(
			"sub.parent_id",
			"in",
			completing.map((card) => card.id),
		)
		.where("sub.deleted_at", "is", null)
		.where(
			sql<boolean>`sub.column_id IS DISTINCT FROM ${input.column.id}
				AND COALESCE(st.category NOT IN ('completed', 'canceled'), true)`,
		)
		.executeTakeFirst();
	const task = completing.find((card) => card.id === open?.parent_id);
	if (!task) return;
	throw new DeletionRefused({
		error: `${task.key ?? task.title} has open Subtasks. Complete or cancel them first.`,
		code: "open_subtasks",
	});
}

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
	const keeps = keepsStatus(input, destination);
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
			keepStatus: keeps(card),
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

	const reopened = await reopenOpened(trx, input);
	if (input.destination) {
		await refuseOpenSubtasks(trx, input, input.destination);
	}
	const moved = input.destination
		? await moveChecked(trx, input, input.destination)
		: [];

	await recordActivity(trx, actor, workspaceId, "delete", {
		payload: { columnTitle: column.title },
	});
	return { title: column.title, moved, deleted, reopened, attachmentPairs };
}

export type AppliedDeletion = Awaited<ReturnType<typeof applyColumnDeletion>>;
