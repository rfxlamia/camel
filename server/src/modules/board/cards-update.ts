import { Router } from "express";
import { db } from "../../db/kysely.js";
import {
	reopenAncestorsField,
	runWithAncestors,
} from "../../lib/ancestor-reopening.js";
import { loadCardAssigneesForCards } from "../../lib/card-assignees.js";
import {
	buildCardResponse,
	loadCardLabelsForCards,
} from "../../lib/card-response.js";
import { moveColumnsField } from "../../lib/column-mapping.js";
import { confirmMoveField, projectMoveAnswer } from "../../lib/project-move.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { publishEvent } from "../../realtime.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { loadCardAttachmentsForCards } from "./attachment-response.js";
import { cardIdParam } from "./board-schemas.js";
import {
	emitCardAssigned,
	emitDueDateChange,
	publishCardWorkspaceEvent,
} from "./card-events.js";
import { selectFullCard } from "./card-read.js";
import { parseCardUpdateBody } from "./card-update-parse.js";
import { writeCardUpdate } from "./card-update-write.js";
import { announceMappedMoves } from "./column-mapping-announce.js";

export const cardsUpdateRouter = Router({ mergeParams: true });

cardsUpdateRouter.patch(
	"/cards/:id",
	requireWorkspaceMember,
	async (req, res) => {
		const { workspaceId } = req.workspace!;

		const body = (req.body ?? {}) as Record<string, unknown>;
		const parsedId = parseWith(cardIdParam, req.params.id);
		if (!parsedId.ok) return sendValidationError(res, parsedId.body);
		const id = parsedId.data;
		const reopenAncestors = parseWith(
			reopenAncestorsField,
			body.reopenAncestors,
		);
		if (!reopenAncestors.ok) {
			return sendValidationError(res, reopenAncestors.body);
		}
		const confirmMove = parseWith(confirmMoveField, body.confirmMove);
		if (!confirmMove.ok) return sendValidationError(res, confirmMove.body);
		const moveColumns = parseWith(moveColumnsField, body.moveColumns);
		if (!moveColumns.ok) return sendValidationError(res, moveColumns.body);
		const parsedBody = await parseCardUpdateBody(body, workspaceId);
		if ("error" in parsedBody) {
			return sendValidationError(res, { error: parsedBody.error });
		}
		const { setFields } = parsedBody;
		const { hasDueDate } = parsedBody.flags;

		const outcome = await runWithAncestors({
			workspaceId,
			actor: req.user!,
			subject:
				typeof setFields.epic_id === "number"
					? { epicId: setFields.epic_id }
					: { cardId: id },
			confirmed: reopenAncestors.data,
			work: (trx) =>
				writeCardUpdate(trx, {
					workspaceId,
					actor: req.user!,
					id,
					body,
					parsed: parsedBody,
					confirmMove: confirmMove.data,
					moveColumns: moveColumns.data,
					reopenAncestors: reopenAncestors.data,
				}),
			succeeded: (written) => written.kind === "ok",
		});
		if (!outcome.ok) return res.status(409).json(outcome.body);
		const { result, reopened } = outcome;

		if (result.kind === "not_found") {
			return res.status(404).json({ error: "card not found" });
		}
		if (result.kind === "bad_request") {
			return sendValidationError(res, {
				error: result.error,
				fieldErrors: result.fieldErrors,
			});
		}
		if (result.kind === "move") {
			return res.status(409).json(projectMoveAnswer(result.move));
		}
		if (result.kind === "conflict") {
			if (result.card) {
				return res.status(409).json({
					error: "Someone else updated this card first.",
					code: "version_conflict",
					card: result.card,
				});
			}
			return res.status(409).json({
				error: "Someone else updated this card first.",
				code: "version_conflict",
			});
		}

		const { updated, prevDueDate, prevAssigneeIds, assigneeSync } = result;

		await announceMappedMoves(workspaceId, req.user!, {
			moved: result.mapped.moved,
			reopened: [...reopened, ...result.mapped.reopened],
		});
		await publishCardWorkspaceEvent(workspaceId, {
			type: "card.updated",
			actor: req.user!,
			cardId: id,
		});
		if (result.leftProject) {
			await publishEvent(workspaceId, {
				type: "tracker.project.updated",
				actor: req.user!,
			});
		}

		const assigneesByCard = await loadCardAssigneesForCards(db, [id]);
		const currentAssigneeIds = (assigneesByCard.get(id) ?? []).map((a) => a.id);

		if (assigneeSync) {
			for (const assigneeId of assigneeSync.added) {
				emitCardAssigned(
					workspaceId,
					req.user!.id,
					id,
					updated.title,
					req.user!.displayName,
					assigneeId,
				);
			}
		}

		if (hasDueDate && updated.due_date !== (prevDueDate ?? null)) {
			emitDueDateChange(
				workspaceId,
				req.user!.id,
				id,
				updated.title,
				req.user!.displayName,
				currentAssigneeIds.length > 0 ? currentAssigneeIds : prevAssigneeIds,
				prevDueDate ?? null,
				updated.due_date,
			);
		}

		const responseRow = await selectFullCard(db)
			.where("c.id", "=", id)
			.where("c.workspace_id", "=", workspaceId)
			.where("c.deleted_at", "is", null)
			.executeTakeFirst();
		if (!responseRow) return res.status(404).json({ error: "card not found" });
		const [labelsByCard, attachmentsByCard] = await Promise.all([
			loadCardLabelsForCards(db, [id]),
			loadCardAttachmentsForCards(db, workspaceId, [id]),
		]);
		res.json(
			buildCardResponse(responseRow, {
				assignees: assigneesByCard.get(id) ?? [],
				labels: labelsByCard.get(id) ?? [],
				attachments: attachmentsByCard.get(id) ?? [],
			}),
		);
	},
);
