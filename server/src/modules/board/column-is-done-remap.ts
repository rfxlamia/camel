import type { AuthUser } from "../../auth.js";
import { formatCardKey } from "../../core/tracker-key.js";
import { type DBExecutor, db } from "../../db/kysely.js";
import { getAttachmentStorage } from "../../lib/attachment-storage.js";
import { getHumanColumns, recordActivity } from "../../lib/helpers.js";
import { setSprintLogActor } from "../../lib/sprint-log-actor.js";
import {
	loadAttachmentPairsForColumn,
	removeAttachmentPairsBestEffort,
} from "./card-attachment-cleanup.js";
import {
	applyCardRemaps,
	loadRemapPlan,
	type RemapCardEvent,
} from "./column-remap-cards.js";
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

/** A card that its column took along. */
type DeletedCardEvent = {
	type: "card.deleted";
	cardId: number;
	payload: { key?: string };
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

		const attachmentPairs = await loadAttachmentPairsForColumn(
			trx,
			input.workspaceId,
			input.columnId,
		);
		const deletedCards = await loadDeletedCardEvents(trx, input);
		const deleted = await trx
			.deleteFrom("columns")
			.where("id", "=", input.columnId)
			.where("workspace_id", "=", input.workspaceId)
			.where("board_id", "is", null)
			.returning(["title"])
			.executeTakeFirstOrThrow();

		const remapData = await loadRemapPlan(
			trx,
			input.workspaceId,
			beforeColumns,
		);
		const cardEvents = await applyCardRemaps(trx, input, remapData);

		await recordActivity(trx, input.actor, input.workspaceId, "delete", {
			payload: { columnTitle: deleted.title },
		});

		return {
			kind: "ok" as const,
			deletedTitle: deleted.title,
			cardEvents: [...deletedCards, ...cardEvents],
			attachmentPairs,
		};
	});

	if (result.kind !== "ok") return result;
	await removeAttachmentPairsBestEffort(
		getAttachmentStorage(),
		result.attachmentPairs,
	);
	const { attachmentPairs: _attachmentPairs, ...publicResult } = result;
	return publicResult;
}

/**
 * One event for each live card of the column, read before they are gone, so
 * that open lists, Planning and Task pages hear of them (#409).
 */
async function loadDeletedCardEvents(
	trx: DBExecutor,
	input: { workspaceId: number; columnId: number },
): Promise<DeletedCardEvent[]> {
	const cards = await trx
		.selectFrom("cards as c")
		.innerJoin("workspaces as w", "w.id", "c.workspace_id")
		.select(["c.id", "c.key_number", "w.name"])
		.where("c.workspace_id", "=", input.workspaceId)
		.where("c.column_id", "=", input.columnId)
		.where("c.deleted_at", "is", null)
		.orderBy("c.id")
		.execute();
	return cards.map((card) => {
		const key = formatCardKey(card.name, card.key_number);
		return {
			type: "card.deleted",
			cardId: card.id,
			payload: key === null ? {} : { key },
		};
	});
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
		.returning(RETURNING_COLUMNS)
		.executeTakeFirstOrThrow();
}
