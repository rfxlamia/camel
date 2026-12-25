import type { AuthUser } from "../../auth.js";
import { type DBExecutor, db } from "../../db/kysely.js";
import { getAttachmentStorage } from "../../lib/attachment-storage.js";
import { getHumanColumns, recordActivity } from "../../lib/helpers.js";
import { setSprintLogActor } from "../../lib/sprint-log-actor.js";
import { removeAttachmentPairsBestEffort } from "./card-attachment-cleanup.js";
import { announceCardDeleted } from "./card-soft-delete.js";
import {
	applyCardRemaps,
	loadRemapPlan,
	type RemapCardEvent,
} from "./column-remap-cards.js";
import { type DeletedCardEvent, retireColumn } from "./column-retire.js";
import { RETURNING_COLUMNS } from "./column-returning.js";

export type ColumnPatchFields = {
	title?: string;
	wip_limit?: number | null;
	policy?: string;
	is_done?: boolean;
	is_signable?: boolean;
	signable_assignee_id?: number | null;
	color?: string | null;
	status_role?: "backlog" | "todo" | "in_progress";
};

type ColumnRow = {
	id: number;
	title: string;
	position: number;
	wip_limit: number | null;
	policy: string;
	is_done: boolean;
	is_signable: boolean;
	signable_assignee_id: number | null;
	color: string | null;
	status_role: "backlog" | "todo" | "in_progress";
};

export type IsDoneRemapResult =
	| { kind: "not_found" }
	| {
			kind: "ok";
			updated: ColumnRow;
			cardEvents: RemapCardEvent[];
	  };

export type DeleteColumnRemapResult =
	| { kind: "not_found" }
	| { kind: "has_parent_tasks" }
	| {
			kind: "ok";
			deletedTitle: string;
			cardEvents: (DeletedCardEvent | RemapCardEvent)[];
	  };

/**
 * Apply a column patch that can change card status (`isDone` and/or
 * `statusRole`, #284) and remap live cards in the same transaction.
 */
export function updateColumnWithStatusRemap(input: {
	workspaceId: number;
	columnId: number;
	isDone?: boolean;
	patchFields: ColumnPatchFields;
	actor: AuthUser;
}): Promise<IsDoneRemapResult> {
	return db.transaction().execute(async (trx) => {
		await trx
			.selectFrom("workspaces")
			.select("id")
			.where("id", "=", input.workspaceId)
			.forUpdate()
			.executeTakeFirstOrThrow();

		await setSprintLogActor(trx, input.actor);
		const beforeColumns = await getHumanColumns(trx, input.workspaceId);
		if (!beforeColumns.some((column) => column.id === input.columnId)) {
			return { kind: "not_found" };
		}

		await clearPreviousDoneColumn(trx, input);
		const updated = await updateDoneColumn(trx, input);
		const plan = await loadRemapPlan(trx, input.workspaceId, beforeColumns);
		const cardEvents = await applyCardRemaps(trx, input, plan);

		await recordActivity(trx, input.actor, input.workspaceId, "update", {
			payload: {
				columnId: input.columnId,
				columnTitle: updated.title,
				...(input.isDone !== undefined && { isDone: input.isDone }),
				...(input.patchFields.status_role !== undefined && {
					statusRole: input.patchFields.status_role,
				}),
				isSignable: updated.is_signable,
				signableAssigneeId: updated.signable_assignee_id,
				color: updated.color,
			},
		});

		return { kind: "ok", updated, cardEvents };
	});
}

export async function deleteColumnWithStatusRemap(input: {
	workspaceId: number;
	columnId: number;
	actor: AuthUser;
}): Promise<DeleteColumnRemapResult> {
	const result = await db.transaction().execute(async (trx) => {
		await trx
			.selectFrom("workspaces")
			.select("id")
			.where("id", "=", input.workspaceId)
			.forUpdate()
			.executeTakeFirstOrThrow();

		await setSprintLogActor(trx, input.actor);
		const beforeColumns = await getHumanColumns(trx, input.workspaceId);
		if (!beforeColumns.some((column) => column.id === input.columnId)) {
			return { kind: "not_found" as const };
		}

		// The lock keeps cards from moving in; creating one waits for the workspace.
		await trx
			.selectFrom("columns")
			.select("id")
			.where("id", "=", input.columnId)
			.forUpdate()
			.execute();
		if (await columnHoldsParentTask(trx, input.columnId)) {
			return { kind: "has_parent_tasks" as const };
		}

		const retired = await retireColumn(trx, input);

		const remapData = await loadRemapPlan(
			trx,
			input.workspaceId,
			beforeColumns,
		);
		const cardEvents = await applyCardRemaps(trx, input, remapData);

		await recordActivity(trx, input.actor, input.workspaceId, "delete", {
			payload: { columnTitle: retired.title },
		});

		return {
			kind: "ok" as const,
			deletedTitle: retired.title,
			cardEvents: [...retired.cardEvents, ...cardEvents],
			attachmentPairs: retired.attachmentPairs,
		};
	});

	if (result.kind !== "ok") return result;
	await removeAttachmentPairsBestEffort(
		getAttachmentStorage(),
		result.attachmentPairs,
	);
	for (const event of result.cardEvents) {
		if (event.type !== "card.deleted") continue;
		announceCardDeleted({ ...input, cardId: event.cardId });
	}
	const { attachmentPairs: _attachmentPairs, ...publicResult } = result;
	return publicResult;
}

/** Deleting the column would also delete these Tasks' Subtasks elsewhere (#476). */
async function columnHoldsParentTask(trx: DBExecutor, columnId: number) {
	const row = await trx
		.selectFrom("cards as sub")
		.innerJoin("cards as task", "task.id", "sub.parent_id")
		.select("sub.id")
		.where("task.column_id", "=", columnId)
		.where("sub.deleted_at", "is", null)
		.limit(1)
		.executeTakeFirst();
	return row !== undefined;
}

async function clearPreviousDoneColumn(
	trx: DBExecutor,
	input: { workspaceId: number; columnId: number; isDone?: boolean },
) {
	if (input.isDone !== true) return;
	await trx
		.updateTable("columns")
		.set({ is_done: false })
		.where("workspace_id", "=", input.workspaceId)
		.where("board_id", "is", null)
		.where("retired_at", "is", null)
		.where("id", "!=", input.columnId)
		.where("is_done", "=", true)
		.execute();
}

async function updateDoneColumn(
	trx: DBExecutor,
	input: {
		workspaceId: number;
		columnId: number;
		patchFields: ColumnPatchFields;
	},
): Promise<ColumnRow> {
	// patchFields already carries is_done and status_role when they were sent.
	return trx
		.updateTable("columns")
		.set(input.patchFields)
		.where("id", "=", input.columnId)
		.where("workspace_id", "=", input.workspaceId)
		.where("board_id", "is", null)
		.where("retired_at", "is", null)
		.returning(RETURNING_COLUMNS)
		.executeTakeFirstOrThrow();
}
