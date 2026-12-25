import { Router } from "express";
import { db } from "../../db/kysely.js";
import {
	type AttachmentPair,
	getAttachmentStorage,
} from "../../lib/attachment-storage.js";
import { setSprintLogActor } from "../../lib/sprint-log-actor.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { optionalVersion } from "../../validators/schemas.js";
import { cardIdParam } from "./board-schemas.js";
import { removeAttachmentPairsBestEffort } from "./card-attachment-cleanup.js";
import { publishCardWorkspaceEvent } from "./card-events.js";
import { announceCardDeleted, softDeleteCard } from "./card-soft-delete.js";
import { lockBoardCard } from "./require-board-card.js";

export const cardsDeleteRouter = Router({ mergeParams: true });

cardsDeleteRouter.delete(
	"/cards/:id",
	requireWorkspaceMember,
	async (req, res) => {
		const { workspaceId } = req.workspace!;

		const parsedId = parseWith(cardIdParam, req.params.id);
		if (!parsedId.ok) return sendValidationError(res, parsedId.body);
		const id = parsedId.data;
		const parsedVersion = parseWith(optionalVersion, req.body?.version);
		if (!parsedVersion.ok) return sendValidationError(res, parsedVersion.body);
		const version = parsedVersion.data;

		type DeleteResult =
			| { kind: "not_found" }
			| { kind: "conflict" }
			| { kind: "ok"; attachmentPairs: AttachmentPair[] };

		const result: DeleteResult = await db.transaction().execute(async (trx) => {
			await setSprintLogActor(trx, req.user!);
			const lockedCard = await lockBoardCard(trx, workspaceId, id);
			if (!lockedCard) return { kind: "not_found" };
			if (version !== undefined && lockedCard.version !== version) {
				return { kind: "conflict" };
			}

			const deleted = await softDeleteCard(trx, {
				workspaceId,
				actor: req.user!,
				cardId: id,
			});
			if (!deleted) return { kind: "not_found" };
			return { kind: "ok", attachmentPairs: deleted.attachmentPairs };
		});

		if (result.kind === "not_found") {
			return res.status(404).json({ error: "card not found" });
		}
		if (result.kind === "conflict") {
			return res.status(409).json({
				error: "Someone else updated this card first.",
				code: "version_conflict",
			});
		}

		await publishCardWorkspaceEvent(workspaceId, {
			type: "card.deleted",
			actor: req.user!,
			cardId: id,
		});
		announceCardDeleted({ workspaceId, actor: req.user!, cardId: id });
		void removeAttachmentPairsBestEffort(
			getAttachmentStorage(),
			result.attachmentPairs,
		);
		res.status(204).end();
	},
);
