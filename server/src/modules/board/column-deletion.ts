// #472 (R5): the checks of a column deletion, under its locks.
import type { AuthUser } from "../../auth.js";
import { removedRequirement } from "../../core/required-columns.js";
import { type DBTransaction, db } from "../../db/kysely.js";
import { getSiblingColumns } from "../../lib/effective-workflow.js";
import { ReopenRefused } from "../../lib/reopen-ancestor.js";
import { setSprintLogActor } from "../../lib/sprint-log-actor.js";
import { workItemRefusal } from "../../lib/work-item-refusal.js";
import { lockWorkspaceMutation } from "../../lib/workspace-mutation-lock.js";
import {
	type AppliedDeletion,
	applyColumnDeletion,
	type DeletionRefusal,
	DeletionRefused,
} from "./column-deletion-apply.js";
import { readDeletionPreview } from "./column-deletion-preview.js";

export type DeletionConfirmation = {
	token: string;
	moveCardIds: number[];
	toColumnId?: number;
	reopenAncestors?: { id: number; version: number }[];
};

export type DeletionResult =
	| ({ kind: "ok" } & AppliedDeletion)
	| { kind: "not_found" }
	| { kind: "invalid"; error: string }
	| { kind: "refused"; body: DeletionRefusal };

/** The column and its siblings, or why it cannot be deleted at all. */
async function findDeletable(
	trx: DBTransaction,
	workspaceId: number,
	columnId: number,
) {
	const workflow = await getSiblingColumns(trx, workspaceId, columnId);
	const column = workflow?.columns.find((other) => other.id === columnId);
	if (!workflow || !column) return { kind: "not_found" as const };
	const { columns } = workflow;
	const refusal = removedRequirement(
		columns,
		columns.filter((other) => other.id !== columnId),
		columnId,
	);
	if (refusal) {
		return {
			kind: "refused" as const,
			body: { error: refusal, code: "required_column" },
		};
	}
	return { kind: "found" as const, column, columns };
}

export function previewColumnDeletion(workspaceId: number, columnId: number) {
	// One snapshot; the deletion reads it all again under its locks.
	return db
		.transaction()
		.setIsolationLevel("repeatable read")
		.execute(async (trx) => {
			const found = await findDeletable(trx, workspaceId, columnId);
			if (found.kind !== "found") return found;
			return {
				kind: "preview" as const,
				preview: await readDeletionPreview(
					trx,
					workspaceId,
					found.column,
					found.columns,
				),
			};
		});
}

async function lockColumnAndCards(trx: DBTransaction, columnId: number) {
	// The lock keeps cards from moving in; creating one waits for the workspace.
	await trx
		.selectFrom("columns")
		.select("id")
		.where("id", "=", columnId)
		.forUpdate()
		.execute();
	await trx
		.selectFrom("cards")
		.select("id")
		.where("column_id", "=", columnId)
		.where("deleted_at", "is", null)
		.orderBy("id")
		.forUpdate()
		.execute();
}

async function deleteUnderLocks(
	trx: DBTransaction,
	input: {
		workspaceId: number;
		columnId: number;
		actor: AuthUser;
		confirmation: DeletionConfirmation | undefined;
	},
): Promise<DeletionResult> {
	const { workspaceId, columnId, actor, confirmation } = input;
	await lockWorkspaceMutation(trx, workspaceId);
	await setSprintLogActor(trx, actor);
	const found = await findDeletable(trx, workspaceId, columnId);
	if (found.kind !== "found") return found;
	await lockColumnAndCards(trx, columnId);
	const { column, columns } = found;
	const preview = await readDeletionPreview(trx, workspaceId, column, columns);

	// Without a confirmation only an empty column goes.
	const needsAnswer = confirmation
		? confirmation.token !== preview.token
		: preview.cards.length > 0;
	if (needsAnswer) {
		return {
			kind: "refused",
			body: {
				error: "Check the cards of this column and confirm the deletion.",
				code: "column_deletion_preview",
				preview,
			},
		};
	}

	const moveCardIds = new Set(confirmation?.moveCardIds);
	const inColumn = new Set(preview.cards.map((card) => card.id));
	if ([...moveCardIds].some((id) => !inColumn.has(id))) {
		return { kind: "invalid", error: "moveCardIds must be in the column" };
	}
	const destination = columns.find(
		(other) => other.id === confirmation?.toColumnId && other.id !== column.id,
	);
	if (moveCardIds.size > 0 && !destination) {
		return { kind: "invalid", error: "toColumnId is required to move cards" };
	}
	if (
		preview.cards.some(
			(card) => card.holdsSubtasks && !moveCardIds.has(card.id),
		)
	) {
		return {
			kind: "refused",
			body: {
				error:
					"A task with Subtasks cannot be deleted here. Check it to move it.",
				code: "column_has_parent_tasks",
			},
		};
	}

	const applied = await applyColumnDeletion(trx, {
		workspaceId,
		actor,
		column,
		columns,
		preview,
		moveCardIds,
		destination: moveCardIds.size > 0 ? destination : undefined,
		confirmedAncestors: confirmation?.reopenAncestors,
	});
	return { kind: "ok", ...applied };
}

export async function deleteColumn(input: {
	workspaceId: number;
	columnId: number;
	actor: AuthUser;
	confirmation: DeletionConfirmation | undefined;
}): Promise<DeletionResult> {
	try {
		return await db
			.transaction()
			.execute((trx) => deleteUnderLocks(trx, input));
	} catch (error) {
		if (error instanceof DeletionRefused || error instanceof ReopenRefused) {
			return { kind: "refused", body: error.body };
		}
		const refusal = workItemRefusal(error);
		if (!refusal) throw error;
		return {
			kind: "refused",
			body: { error: refusal.message, code: refusal.code },
		};
	}
}
