// One card's move: the WIP-enforced core flow.
import { sql } from "kysely";
import type { AuthUser } from "../../auth.js";
import { columnStartsWork } from "../../core/column-status-map.js";
import { doneAtOnMove } from "../../core/done-at-on-move.js";
import { checkWipLimit } from "../../core/wip.js";
import type { DBTransaction } from "../../db/kysely.js";
import { isArchivedWork } from "../../lib/archived-projects.js";
import { addCardAssignee } from "../../lib/card-assignees.js";
import { recordActivity } from "../../lib/helpers.js";
import { setSprintLogActor } from "../../lib/sprint-log-actor.js";
import { hasSubtasks, lockParentToOpen } from "../../lib/work-item-subtasks.js";
import {
	countedTasks,
	type MoveSibling,
	placeMovedCard,
} from "./card-move-position.js";
import { resolveMoveStatus } from "./card-move-status.js";
import { lockBoardCard } from "./require-board-card.js";

export type MoveResult =
	| { kind: "not_found_card" }
	| { kind: "conflict" }
	| { kind: "not_found_column" }
	| { kind: "wip"; reason?: string }
	| { kind: "agent_board" }
	| {
			kind: "ok";
			isSameColumn: boolean;
			/** Sibling positions in the target column were respaced. */
			rebalanced: boolean;
			cardTitle: string;
			addedSignableAssignee: number | null;
	  };

/** Moves one card inside the caller's transaction, WIP limit enforced. */
export async function moveCard(
	trx: DBTransaction,
	input: {
		workspaceId: number;
		actor: AuthUser;
		cardId: number;
		toColumnId: number;
		index: number;
		version: number | undefined;
		withSubtasks: boolean;
		/** The status and its timestamps stay, whatever the column says (#472). */
		keepStatus?: boolean;
		/**
		 * The cards of each target column, for a caller that moves many in one
		 * transaction: read and locked once, then kept as its own moves leave them.
		 * Nothing else changes them meanwhile: the column lock stops a card from
		 * entering, the row locks stop one from leaving, and a Trash restore, which
		 * needs neither, takes the workspace lock that every such caller holds.
		 */
		lanes?: Map<number, MoveSibling[]>;
	},
): Promise<MoveResult> {
	const { workspaceId, cardId, toColumnId, index, version, withSubtasks } =
		input;
	await setSprintLogActor(trx, input.actor);
	const card = await lockBoardCard(trx, workspaceId, cardId);
	if (!card) return { kind: "not_found_card" };

	if (version !== undefined && card.version !== version) {
		return { kind: "conflict" };
	}

	const target = await trx
		.selectFrom("columns")
		.select([
			"id",
			"board_id",
			"project_id",
			"wip_limit",
			"is_done",
			"is_signable",
			"signable_assignee_id",
			"status_role",
		])
		.where("id", "=", toColumnId)
		.where("workspace_id", "=", workspaceId)
		.where("retired_at", "is", null)
		.forUpdate()
		.executeTakeFirst();
	if (!target) return { kind: "not_found_column" };

	// Subtasks and their Tasks stay on the workspace Board (#476).
	if (
		target.board_id !== null &&
		(card.item_type === "subtask" || (await hasSubtasks(trx, cardId)))
	) {
		return { kind: "agent_board" };
	}

	const isSameColumn = card.column_id === toColumnId;

	const { statusId: destinationStatusId, sourceIsDone } = input.keepStatus
		? { statusId: undefined, sourceIsDone: target.is_done }
		: await resolveMoveStatus(trx, {
				workspaceId,
				fromColumnId: card.column_id,
				target,
			});
	if (destinationStatusId !== undefined) {
		await lockParentToOpen(trx, card, destinationStatusId, {
			inColumn: toColumnId,
		});
	}

	const siblings =
		input.lanes?.get(toColumnId)?.filter((other) => other.id !== cardId) ??
		(await trx
			.selectFrom("cards")
			.select([
				"id",
				"position",
				"item_type",
				isArchivedWork("cards").as("archived"),
			])
			.where("column_id", "=", toColumnId)
			.where("workspace_id", "=", workspaceId)
			.where("id", "<>", cardId)
			.where("deleted_at", "is", null)
			.orderBy("position")
			.orderBy("id")
			.forUpdate()
			.execute());

	const wip = checkWipLimit({
		currentCount: countedTasks(siblings),
		wipLimit: target.wip_limit,
		isSameColumn,
	});
	if (card.item_type === "task" && !card.archived && !wip.allowed)
		return { kind: "wip", reason: wip.reason };

	const { position, rebalanced, order } = await placeMovedCard(trx, {
		workspaceId,
		columnId: toColumnId,
		siblings,
		moving: { id: cardId, item_type: card.item_type, archived: card.archived },
		index,
		// A bulk move counts every card of the column.
		shows: (other) =>
			input.lanes !== undefined ||
			(!other.archived && (withSubtasks || other.item_type === "task")),
	});

	if (destinationStatusId !== undefined) {
		await lockParentToOpen(trx, card, destinationStatusId);
	}
	await trx
		.updateTable("cards")
		.set({
			column_id: toColumnId,
			position,
			version: sql`version + 1`,
			...(destinationStatusId !== undefined
				? { status_id: destinationStatusId }
				: {}),
			...(input.keepStatus
				? {}
				: {
						started_at: sql`CASE WHEN started_at IS NULL AND ${columnStartsWork(target)} THEN now() ELSE started_at END`,
						done_at: doneAtOnMove(target.is_done, sourceIsDone),
					}),
		})
		.where("id", "=", cardId)
		.execute();
	input.lanes?.set(toColumnId, order);

	let addedSignableAssignee: number | null = null;
	// Nobody is put on work that cannot be seen or changed.
	if (
		!card.archived &&
		target.is_signable &&
		target.signable_assignee_id != null &&
		!isSameColumn
	) {
		const added = await addCardAssignee(
			trx,
			cardId,
			target.signable_assignee_id,
		);
		if (added) {
			addedSignableAssignee = target.signable_assignee_id;
		}
	}

	await recordActivity(
		trx,
		input.actor,
		workspaceId,
		isSameColumn ? "reorder" : "move",
		{
			cardId,
			fromColumnId: card.column_id,
			toColumnId,
			payload: { cardTitle: card.title },
		},
	);

	return {
		kind: "ok",
		isSameColumn,
		rebalanced,
		cardTitle: card.title,
		addedSignableAssignee,
	};
}
