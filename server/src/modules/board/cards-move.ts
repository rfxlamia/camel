import { Router } from "express";
import {
	reopenAncestorsField,
	runWithAncestors,
} from "../../lib/ancestor-reopening.js";
import { publishReopenedAncestors } from "../../lib/ancestor-reopening-events.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { optionalVersion } from "../../validators/schemas.js";
import { cardIdParam } from "./board-schemas.js";
import { emitCardAssigned, publishCardWorkspaceEvent } from "./card-events.js";
import { moveCard } from "./card-move.js";
import { hydrateCard } from "./card-read.js";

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
		const reopenAncestors = parseWith(
			reopenAncestorsField,
			req.body?.reopenAncestors,
		);
		if (!reopenAncestors.ok) {
			return sendValidationError(res, reopenAncestors.body);
		}

		const outcome = await runWithAncestors({
			workspaceId,
			actor: req.user!,
			subject: { cardId },
			confirmed: reopenAncestors.data,
			work: (trx) =>
				moveCard(trx, {
					workspaceId,
					actor: req.user!,
					cardId,
					toColumnId,
					index,
					version,
					withSubtasks,
				}),
			succeeded: (moved) => moved.kind === "ok",
		});
		if (!outcome.ok) return res.status(409).json(outcome.body);
		const { result, reopened } = outcome;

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

		await publishReopenedAncestors(workspaceId, req.user!, reopened);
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
