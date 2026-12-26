import { sql } from "kysely";
import type { AuthUser } from "../auth.js";
import type { DBTransaction } from "../db/kysely.js";
import { isArchivedWork } from "../lib/archived-projects.js";
import { addCardAssignee } from "../lib/card-assignees.js";
import { recordActivity } from "../lib/helpers.js";
import { setSprintLogActor } from "../lib/sprint-log-actor.js";
import { lockParentToOpen } from "../lib/work-item-subtasks.js";
import {
	columnStartsWork,
	mapColumnSlots,
	type StatusSlot,
	statusIdForSlot,
} from "./column-status-map.js";
import { chooseColumnForStatusChange } from "./column-status-reverse.js";
import { doneAtOnMove, sourceIsDoneForMove } from "./done-at-on-move.js";
import { positionBetween } from "./position.js";
import { checkWipLimit } from "./wip.js";

export type BoardCardStatusChangeResult =
	| { kind: "not_found" }
	| { kind: "conflict" }
	| { kind: "invalid_status" }
	| { kind: "unmappable"; statusName?: string }
	| { kind: "column_mismatch" }
	| { kind: "column_choice"; columns: { id: number; title: string }[] }
	| { kind: "wip"; reason?: string }
	| {
			kind: "ok";
			moved: boolean;
			cardTitle: string;
			addedSignableAssignee?: number;
	  };

export async function applyBoardCardStatusChange(
	trx: DBTransaction,
	params: {
		workspaceId: number;
		actor: AuthUser;
		cardId: number;
		targetStatusId: number;
		version?: number;
		/** The column the member chose among those of the status (#472). */
		columnId?: number;
		/** Set when a member can be asked which column; else the first one. */
		askColumn?: boolean;
		/** False for system moves (GitHub sync) that must not be held by a WIP limit. */
		enforceWip?: boolean;
	},
): Promise<BoardCardStatusChangeResult> {
	await setSprintLogActor(trx, params.actor);
	const card = await trx
		.selectFrom("cards")
		.select([
			"id",
			"column_id",
			"title",
			"version",
			"started_at",
			"done_at",
			"item_type",
			"parent_id",
			"status_id",
			isArchivedWork("cards").as("archived"),
		])
		.where("id", "=", params.cardId)
		.where("workspace_id", "=", params.workspaceId)
		.where("deleted_at", "is", null)
		.where("column_id", "is not", null)
		.forUpdate()
		.executeTakeFirst();
	if (!card) return { kind: "not_found" };
	if (params.version !== undefined && card.version !== params.version) {
		return { kind: "conflict" };
	}

	const statusRow = await trx
		.selectFrom("tracker_vocabularies")
		.select(["id", "slot", "name"])
		.where("id", "=", params.targetStatusId)
		.where("workspace_id", "=", params.workspaceId)
		.where("kind", "=", "status")
		.executeTakeFirst();
	if (!statusRow?.slot) return { kind: "invalid_status" };

	if (card.column_id == null) return { kind: "unmappable" };

	const targetSlot = statusRow.slot as StatusSlot;
	const destinationColumn = await trx
		.selectFrom("columns")
		.select(["board_id", "project_id"])
		.where("id", "=", card.column_id)
		.where("workspace_id", "=", params.workspaceId)
		.executeTakeFirst();
	if (!destinationColumn) return { kind: "not_found" };

	const siblingColumns = await trx
		.selectFrom("columns")
		.select(["id", "title", "position", "is_done", "status_role"])
		.where("workspace_id", "=", params.workspaceId)
		.where(
			sql<boolean>`board_id IS NOT DISTINCT FROM ${destinationColumn.board_id}`,
		)
		.where(
			sql<boolean>`project_id IS NOT DISTINCT FROM ${destinationColumn.project_id}`,
		)
		.where("retired_at", "is", null)
		.orderBy("position")
		.orderBy("id")
		.execute();

	const statusRows = await trx
		.selectFrom("tracker_vocabularies")
		.select(["id", "kind", "slot"])
		.where("workspace_id", "=", params.workspaceId)
		.where("kind", "=", "status")
		.execute();

	const choice = chooseColumnForStatusChange({
		currentColumnId: card.column_id,
		targetSlot,
		columns: siblingColumns,
		columnId: params.columnId,
		ask: params.askColumn,
	});

	if (choice.kind === "unmappable") {
		return { kind: "unmappable", statusName: statusRow.name };
	}
	if (choice.kind === "mismatch") return { kind: "column_mismatch" };
	if (choice.kind === "choice") {
		return {
			kind: "column_choice",
			columns: choice.columnIds.flatMap((id) =>
				siblingColumns
					.filter((column) => column.id === id)
					.map(({ title }) => ({ id, title })),
			),
		};
	}

	if (choice.kind === "keep") {
		await lockParentToOpen(trx, card, params.targetStatusId);
		await trx
			.updateTable("cards")
			.set({
				status_id: params.targetStatusId,
				version: sql`version + 1`,
			})
			.where("id", "=", params.cardId)
			.execute();
		await recordActivity(trx, params.actor, params.workspaceId, "update", {
			cardId: params.cardId,
			payload: { cardTitle: card.title, field: "status" },
		});
		return { kind: "ok", moved: false, cardTitle: card.title };
	}

	const toColumnId = choice.columnId;
	const slot = mapColumnSlots(siblingColumns).get(toColumnId);
	if (!slot) return { kind: "not_found" };
	const effectiveStatusId = statusIdForSlot(statusRows, slot);
	if (effectiveStatusId === null) return { kind: "invalid_status" };

	if (toColumnId === card.column_id) {
		await lockParentToOpen(trx, card, effectiveStatusId);
		await trx
			.updateTable("cards")
			.set({
				status_id: effectiveStatusId,
				version: sql`version + 1`,
			})
			.where("id", "=", params.cardId)
			.execute();
		await recordActivity(trx, params.actor, params.workspaceId, "update", {
			cardId: params.cardId,
			payload: { cardTitle: card.title, field: "status" },
		});
		return { kind: "ok", moved: false, cardTitle: card.title };
	}

	const target = await trx
		.selectFrom("columns")
		.select([
			"id",
			"wip_limit",
			"is_done",
			"is_signable",
			"signable_assignee_id",
			"status_role",
		])
		.where("id", "=", toColumnId)
		.where("workspace_id", "=", params.workspaceId)
		.where("retired_at", "is", null)
		.forUpdate()
		.executeTakeFirst();
	if (!target) return { kind: "not_found" };

	await lockParentToOpen(trx, card, effectiveStatusId, {
		inColumn: toColumnId,
	});
	const siblings = await trx
		.selectFrom("cards")
		.select(["position", "item_type", isArchivedWork("cards").as("archived")])
		.where("column_id", "=", toColumnId)
		.where("workspace_id", "=", params.workspaceId)
		.where("deleted_at", "is", null)
		.orderBy("position")
		.forUpdate()
		.execute();

	const wip = checkWipLimit({
		currentCount: siblings.filter((s) => s.item_type === "task" && !s.archived)
			.length,
		wipLimit: target.wip_limit,
		isSameColumn: false,
	});
	// WIP limits count Tasks and never hold back a Subtask (#476).
	if (
		params.enforceWip !== false &&
		card.item_type === "task" &&
		!card.archived &&
		!wip.allowed
	) {
		return { kind: "wip", reason: wip.reason };
	}

	const maxPosition = siblings.at(-1)?.position ?? null;
	const position = positionBetween(
		maxPosition == null ? null : Number(maxPosition),
		null,
	);

	let sourceIsDone = sourceIsDoneForMove({
		isSameColumn: false,
		targetIsDone: target.is_done,
		sourceColumnId: card.column_id,
		siblingColumns,
	});
	if (sourceIsDone === "missing") {
		const sourceColumn = await trx
			.selectFrom("columns")
			.select("is_done")
			.where("id", "=", card.column_id)
			.where("workspace_id", "=", params.workspaceId)
			.executeTakeFirst();
		if (!sourceColumn) {
			throw new Error("Source column is not in the workspace board geometry");
		}
		sourceIsDone = sourceColumn.is_done;
	}

	await lockParentToOpen(trx, card, effectiveStatusId);
	await trx
		.updateTable("cards")
		.set({
			column_id: toColumnId,
			position,
			status_id: effectiveStatusId,
			version: sql`version + 1`,
			started_at: sql`CASE WHEN started_at IS NULL AND ${columnStartsWork(target)} THEN now() ELSE started_at END`,
			done_at: doneAtOnMove(target.is_done, sourceIsDone),
		})
		.where("id", "=", params.cardId)
		.execute();

	let addedSignableAssignee: number | undefined;
	if (
		!card.archived &&
		target.is_signable &&
		target.signable_assignee_id != null
	) {
		const added = await addCardAssignee(
			trx,
			params.cardId,
			target.signable_assignee_id,
		);
		if (added) {
			addedSignableAssignee = target.signable_assignee_id;
		}
	}

	await recordActivity(trx, params.actor, params.workspaceId, "move", {
		cardId: params.cardId,
		fromColumnId: card.column_id,
		toColumnId,
		payload: { cardTitle: card.title },
	});

	return {
		kind: "ok",
		moved: true,
		cardTitle: card.title,
		addedSignableAssignee,
	};
}
