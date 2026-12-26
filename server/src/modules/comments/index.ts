import { type Request, type Response, Router } from "express";
import { db } from "../../db/kysely.js";
import { domainBus, EVENTS } from "../../events.js";
import { recordActivity } from "../../lib/helpers.js";
import { logger } from "../../lib/logger.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { publishEvent } from "../../realtime.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { lockBoardCard, requireBoardCard } from "../board/index.js";
import { createComment, listComments } from "./comments-data.js";
import { commentCardIdParam, createCommentBody } from "./comments-schemas.js";

export type { CommentResponse } from "./comments-data.js";

export const commentsRouter = Router({ mergeParams: true });

function cardIdFrom(req: Request, res: Response): number | null {
	const parsed = parseWith(commentCardIdParam, req.params.cardId);
	if (!parsed.ok) {
		sendValidationError(res, parsed.body);
		return null;
	}
	return parsed.data;
}

commentsRouter.get(
	"/cards/:cardId/comments",
	requireWorkspaceMember,
	async (req, res) => {
		const cardId = cardIdFrom(req, res);
		if (cardId === null) return;
		const workspaceId = req.workspace!.workspaceId;
		const card = await requireBoardCard(db, workspaceId, cardId);
		if (!card) return res.status(404).json({ error: "Not found" });
		res.json({
			comments: await listComments(db, workspaceId, cardId),
			...(card.archived && { projectArchived: true }),
		});
	},
);

commentsRouter.post(
	"/cards/:cardId/comments",
	requireWorkspaceMember,
	async (req, res) => {
		const cardId = cardIdFrom(req, res);
		if (cardId === null) return;
		const parsed = parseWith(createCommentBody, req.body ?? {});
		if (!parsed.ok) return sendValidationError(res, parsed.body);
		const workspaceId = req.workspace!.workspaceId;
		const actor = req.user!;

		const saved = await db.transaction().execute(async (trx) => {
			const card = await lockBoardCard(trx, workspaceId, cardId);
			if (!card) return null;
			const created = await createComment(trx, {
				workspaceId,
				cardId,
				authorId: actor.id,
				body: parsed.data.body,
				attachmentIds: parsed.data.attachmentIds,
			});
			if ("invalidAttachments" in created) return created;
			await recordActivity(trx, actor, workspaceId, "comment_added", {
				cardId,
				payload: { commentId: created.id },
			});
			return { created, cardTitle: card.title };
		});
		if (!saved) return res.status(404).json({ error: "Not found" });
		if ("invalidAttachments" in saved) {
			return sendValidationError(res, {
				error: "attachmentIds must be images on this card",
			});
		}
		const comment = saved.created;

		domainBus.emit(EVENTS.COMMENT_CREATED, {
			type: EVENTS.COMMENT_CREATED,
			workspaceId,
			actorId: actor.id,
			payload: {
				cardId,
				cardTitle: saved.cardTitle,
				commentId: comment.id,
				body: comment.body,
				actorDisplayName: actor.displayName,
			},
		});

		try {
			await publishEvent(workspaceId, {
				type: "comment.created",
				actor,
				cardId,
				workspaceId,
			});
		} catch (err) {
			logger.error({ err, cardId }, "Failed to publish comment event");
		}
		res.status(201).json(comment);
	},
);
