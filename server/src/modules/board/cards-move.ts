import { Router } from "express";
import { sql } from "kysely";
import { columnStartsWork } from "../../core/column-status-map.js";
import { doneAtOnMove } from "../../core/done-at-on-move.js";
import { checkWipLimit } from "../../core/wip.js";
import { type DBTransaction, db } from "../../db/kysely.js";
import { addCardAssignee } from "../../lib/card-assignees.js";
import { recordActivity } from "../../lib/helpers.js";
import { retryWhileBusy, TASKS_BUSY } from "../../lib/retry-while-busy.js";
import {
	hasLiveSubtasks,
	lockParentToOpen,
} from "../../lib/work-item-subtasks.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { optionalVersion } from "../../validators/schemas.js";
import { cardIdParam } from "./board-schemas.js";
import { emitCardAssigned, publishCardWorkspaceEvent } from "./card-events.js";
import { placeMovedCard } from "./card-move-position.js";
import { resolveMoveStatus } from "./card-move-status.js";
import { hydrateCard } from "./card-read.js";
import { requireBoardCard } from "./require-board-card.js";

export const cardsMoveRouter = Router({ mergeParams: true });

// ---- Move (the WIP-enforced core flow) --------------------------------------

cardsMoveRouter.post(
	"/cards/:id/move",
	requireWorkspaceMember,
	async (req, res) => {
		const { workspaceId } = req.workspace!;

		const parsedId = parseWith(cardIdParam, req.params.id);
		if (!parsedId.ok) return sendValidationError(res, parsedId.body);
		const cardId = parsedId.data;
		const {
			toColumnId,
			index,
			statusId,
			withSubtasks = false,
		} = req.body ?? {};
		if (statusId !== undefined) {
			return sendValidationError(res, {
				error: "statusId is not accepted for card moves",
			});
		}
		if (
			!Number.isInteger(toColumnId) ||
			!Number.isInteger(index) ||
			index < 0
		) {
			return sendValidationError(res, {
				error: "toColumnId and index are required",
			});
		}
		if (typeof withSubtasks !== "boolean") {
			return sendValidationError(res, {
				error: "withSubtasks must be a boolean",
			});
		}
		const parsedVersion = parseWith(optionalVersion, req.body?.version);
		if (!parsedVersion.ok) return sendValidationError(res, parsedVersion.body);
		const version = parsedVersion.data;

		type MoveResult =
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

		const moveCard = async (trx: DBTransaction): Promise<MoveResult> => {
			const card = await requireBoardCard(trx, workspaceId, cardId, {
				lock: true,
			});
			if (!card) return { kind: "not_found_card" };

			if (version !== undefined && card.version !== version) {
				return { kind: "conflict" };
			}

			const target = await trx
				.selectFrom("columns")
				.select([
					"id",
					"board_id",
					"wip_limit",
					"is_done",
					"is_signable",
					"signable_assignee_id",
					"status_role",
				])
				.where("id", "=", toColumnId)
				.where("workspace_id", "=", workspaceId)
				.forUpdate()
				.executeTakeFirst();
			if (!target) return { kind: "not_found_column" };

			// Subtasks and their Tasks stay on the workspace Board (#476).
			if (
				target.board_id !== null &&
				(card.item_type === "subtask" || (await hasLiveSubtasks(trx, cardId)))
			) {
				return { kind: "agent_board" };
			}

			const isSameColumn = card.column_id === toColumnId;

			const { statusId: destinationStatusId, sourceIsDone } =
				await resolveMoveStatus(trx, {
					workspaceId,
					fromColumnId: card.column_id,
					target,
				});
			if (destinationStatusId !== undefined) {
				await lockParentToOpen(trx, card, destinationStatusId, {
					inColumn: toColumnId,
				});
			}

			const siblings = await trx
				.selectFrom("cards")
				.select(["id", "position", "item_type"])
				.where("column_id", "=", toColumnId)
				.where("workspace_id", "=", workspaceId)
				.where("id", "<>", cardId)
				.where("deleted_at", "is", null)
				.orderBy("position")
				.orderBy("id")
				.forUpdate()
				.execute();

			const wip = checkWipLimit({
				currentCount: siblings.filter((s) => s.item_type === "task").length,
				wipLimit: target.wip_limit,
				isSameColumn,
			});
			if (card.item_type === "task" && !wip.allowed)
				return { kind: "wip", reason: wip.reason };

			const { position, rebalanced } = await placeMovedCard(trx, {
				workspaceId,
				columnId: toColumnId,
				siblings,
				index,
				withSubtasks,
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
					started_at: sql`CASE WHEN started_at IS NULL AND ${columnStartsWork(target)} THEN now() ELSE started_at END`,
					done_at: doneAtOnMove(target.is_done, sourceIsDone),
				})
				.where("id", "=", cardId)
				.execute();

			let addedSignableAssignee: number | null = null;
			if (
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
				req.user!,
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
		};
		const result = await retryWhileBusy(() =>
			db.transaction().execute(moveCard),
		);

		if (result.kind === "busy") return res.status(409).json(TASKS_BUSY);

		if (result.kind === "not_found_card") {
			return res.status(404).json({ error: "card not found" });
		}
		if (result.kind === "conflict") {
			return res.status(409).json({
				error: "Someone else moved this card first.",
				code: "version_conflict",
			});
		}
		if (result.kind === "not_found_column") {
			return res.status(404).json({ error: "column not found" });
		}
		if (result.kind === "agent_board") {
			return sendValidationError(res, {
				error:
					"A Subtask, or a task with Subtasks, cannot move to an agent board.",
			});
		}
		if (result.kind === "wip") {
			return res.status(409).json({
				error: "WIP limit reached for this column",
				reason: result.reason,
			});
		}

		await publishCardWorkspaceEvent(workspaceId, {
			type: result.isSameColumn ? "card.reordered" : "card.moved",
			actor: req.user!,
			cardId,
			// A respaced column moved siblings too, so live lists must reload.
			extraPayload: result.rebalanced ? { rebalanced: true } : undefined,
		});

		if (result.addedSignableAssignee !== null) {
			emitCardAssigned(
				workspaceId,
				req.user!.id,
				cardId,
				result.cardTitle,
				req.user!.displayName,
				result.addedSignableAssignee,
			);
		}

		const cardResponse = await hydrateCard(cardId, workspaceId);
		res.json(cardResponse);
	},
);
