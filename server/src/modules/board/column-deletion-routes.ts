// #472 (R5): preview and delete a workspace column.
import { Router } from "express";
import { z } from "zod";
import type { AuthUser } from "../../auth.js";

import { publishReopenedAncestors } from "../../lib/ancestor-reopening-events.js";
import { getAttachmentStorage } from "../../lib/attachment-storage.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { type BoardEvent, publishEvent } from "../../realtime.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { columnIdParam } from "./board-schemas.js";
import { removeAttachmentPairsBestEffort } from "./card-attachment-cleanup.js";
import { emitCardAssigned, publishCardWorkspaceEvent } from "./card-events.js";
import { announceCardDeleted } from "./card-soft-delete.js";
import { deleteColumn, previewColumnDeletion } from "./column-deletion.js";
import type { AppliedDeletion } from "./column-deletion-apply.js";

const cardId = z.int().positive().max(2_147_483_647);
const confirmationSchema = z.strictObject({
	token: z.string().max(64),
	moveCardIds: z
		.array(cardId)
		.refine((ids) => new Set(ids).size === ids.length, {
			error: "moveCardIds must not repeat a card",
		}),
	toColumnId: cardId.optional(),
	reopenAncestors: z
		.array(z.strictObject({ id: cardId, version: cardId }))
		.refine((list) => new Set(list.map((a) => a.id)).size === list.length, {
			error: "reopenAncestors must not repeat an item",
		})
		.optional(),
});

/** Call after the commit. */
async function announce(
	workspaceId: number,
	actor: AuthUser,
	result: AppliedDeletion,
) {
	await publishReopenedAncestors(workspaceId, actor, result.reopened);
	for (const card of result.moved) {
		await publishCardWorkspaceEvent(workspaceId, {
			type: "card.moved",
			actor,
			cardId: card.cardId,
			extraPayload: card.rebalanced ? { rebalanced: true } : undefined,
		});
		if (card.addedAssignee !== null) {
			emitCardAssigned(
				workspaceId,
				actor.id,
				card.cardId,
				card.title,
				actor.displayName,
				card.addedAssignee,
			);
		}
	}
	for (const { cardId, key } of result.deleted) {
		await publishEvent(workspaceId, {
			type: "card.deleted",
			cardId,
			payload: key === null ? {} : { key },
			actor,
		} as BoardEvent);
		announceCardDeleted({ workspaceId, actor, cardId });
	}
	await publishEvent(workspaceId, {
		type: "column.deleted",
		actor,
		payload: { columnTitle: result.title },
	} as BoardEvent);
}

export const columnDeletionRouter = Router({ mergeParams: true });

columnDeletionRouter.get(
	"/columns/:id/deletion",
	requireWorkspaceMember,
	async (req, res) => {
		const { workspaceId } = req.workspace!;
		const parsedId = parseWith(columnIdParam, req.params.id);
		if (!parsedId.ok) return sendValidationError(res, parsedId.body);

		const result = await previewColumnDeletion(workspaceId, parsedId.data, {
			id: req.user!.id,
			role: req.workspace!.role,
		});
		if (result.kind === "not_found") {
			return res.status(404).json({ error: result.error });
		}
		if (result.kind === "forbidden") {
			return res.status(403).json({ error: result.error });
		}
		if (result.kind === "refused") return res.status(409).json(result.body);
		res.json(result.preview);
	},
);

columnDeletionRouter.delete(
	"/columns/:id",
	requireWorkspaceMember,
	async (req, res) => {
		const { workspaceId } = req.workspace!;
		const parsedId = parseWith(columnIdParam, req.params.id);
		if (!parsedId.ok) return sendValidationError(res, parsedId.body);
		const bare = Object.keys(req.body ?? {}).length === 0;
		const parsedBody = parseWith(
			confirmationSchema.optional(),
			bare ? undefined : req.body,
		);
		if (!parsedBody.ok) return sendValidationError(res, parsedBody.body);

		const result = await deleteColumn({
			workspaceId,
			columnId: parsedId.data,
			actor: req.user!,
			role: req.workspace!.role,
			confirmation: parsedBody.data,
		});
		if (result.kind === "not_found") {
			return res.status(404).json({ error: result.error });
		}
		if (result.kind === "forbidden") {
			return res.status(403).json({ error: result.error });
		}
		if (result.kind === "invalid") {
			return sendValidationError(res, { error: result.error });
		}
		if (result.kind === "refused") return res.status(409).json(result.body);

		await announce(workspaceId, req.user!, result);
		void removeAttachmentPairsBestEffort(
			getAttachmentStorage(),
			result.attachmentPairs,
		);
		res.status(204).end();
	},
);
