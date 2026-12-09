import { type Request, type Response, Router } from "express";
import type { AuthUser } from "../../auth.js";
import { db } from "../../db/kysely.js";
import { recordActivity } from "../../lib/helpers.js";
import { logger } from "../../lib/logger.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { publishEvent } from "../../realtime.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { requireBoardCard } from "../board/index.js";
import {
	deleteChecklistItem,
	findChecklistItem,
	insertChecklistItem,
	listChecklistItems,
	updateChecklistItem,
} from "./checklist-data.js";
import {
	checklistCardIdParam,
	checklistItemIdParam,
	createChecklistItemBody,
	patchChecklistItemBody,
} from "./checklist-schemas.js";

export type { ChecklistItemResponse } from "./checklist-data.js";

export const checklistRouter = Router({ mergeParams: true });

function idFrom(
	schema: typeof checklistCardIdParam,
	raw: unknown,
	res: Response,
): number | null {
	const parsed = parseWith(schema, raw);
	if (!parsed.ok) {
		sendValidationError(res, parsed.body);
		return null;
	}
	return parsed.data;
}

async function announce(workspaceId: number, actor: AuthUser, cardId: number) {
	try {
		await publishEvent(workspaceId, {
			type: "card.updated",
			actor,
			cardId,
			workspaceId,
		});
	} catch (err) {
		logger.error({ err, cardId }, "Failed to publish checklist event");
	}
}

const notFound = (res: Response) =>
	res.status(404).json({ error: "Not found" });

checklistRouter.get(
	"/cards/:cardId/checklist",
	requireWorkspaceMember,
	async (req: Request, res: Response) => {
		const cardId = idFrom(checklistCardIdParam, req.params.cardId, res);
		if (cardId === null) return;
		const workspaceId = req.workspace!.workspaceId;
		if (!(await requireBoardCard(db, workspaceId, cardId)))
			return notFound(res);
		res.json({ items: await listChecklistItems(db, workspaceId, cardId) });
	},
);

checklistRouter.post(
	"/cards/:cardId/checklist",
	requireWorkspaceMember,
	async (req: Request, res: Response) => {
		const cardId = idFrom(checklistCardIdParam, req.params.cardId, res);
		if (cardId === null) return;
		const parsed = parseWith(createChecklistItemBody, req.body ?? {});
		if (!parsed.ok) return sendValidationError(res, parsed.body);
		const workspaceId = req.workspace!.workspaceId;
		const actor = req.user!;
		const item = await db.transaction().execute(async (trx) => {
			if (!(await requireBoardCard(trx, workspaceId, cardId, { lock: true })))
				return null;
			const created = await insertChecklistItem(trx, {
				workspaceId,
				cardId,
				createdBy: actor.id,
				title: parsed.data.title,
			});
			await recordActivity(trx, actor, workspaceId, "checklist_item_added", {
				cardId,
				payload: { itemId: created.id, title: created.title },
			});
			return created;
		});
		if (!item) return notFound(res);
		await announce(workspaceId, actor, cardId);
		res.status(201).json(item);
	},
);

checklistRouter.patch(
	"/cards/:cardId/checklist/:itemId",
	requireWorkspaceMember,
	async (req: Request, res: Response) => {
		const cardId = idFrom(checklistCardIdParam, req.params.cardId, res);
		if (cardId === null) return;
		const itemId = idFrom(checklistItemIdParam, req.params.itemId, res);
		if (itemId === null) return;
		const parsed = parseWith(patchChecklistItemBody, req.body ?? {});
		if (!parsed.ok) return sendValidationError(res, parsed.body);
		const workspaceId = req.workspace!.workspaceId;
		const actor = req.user!;
		const item = await db.transaction().execute(async (trx) => {
			if (!(await requireBoardCard(trx, workspaceId, cardId, { lock: true })))
				return null;
			const before = await findChecklistItem(trx, workspaceId, cardId, itemId);
			if (!before) return null;
			const updated = await updateChecklistItem(trx, itemId, parsed.data);
			if (updated.title !== before.title) {
				await recordActivity(
					trx,
					actor,
					workspaceId,
					"checklist_item_renamed",
					{
						cardId,
						payload: {
							itemId,
							title: updated.title,
							previousTitle: before.title,
						},
					},
				);
			}
			if (updated.done !== before.done) {
				await recordActivity(
					trx,
					actor,
					workspaceId,
					updated.done ? "checklist_item_checked" : "checklist_item_unchecked",
					{ cardId, payload: { itemId, title: updated.title } },
				);
			}
			return updated;
		});
		if (!item) return notFound(res);
		await announce(workspaceId, actor, cardId);
		res.json(item);
	},
);

checklistRouter.delete(
	"/cards/:cardId/checklist/:itemId",
	requireWorkspaceMember,
	async (req: Request, res: Response) => {
		const cardId = idFrom(checklistCardIdParam, req.params.cardId, res);
		if (cardId === null) return;
		const itemId = idFrom(checklistItemIdParam, req.params.itemId, res);
		if (itemId === null) return;
		const workspaceId = req.workspace!.workspaceId;
		const actor = req.user!;
		const removed = await db.transaction().execute(async (trx) => {
			if (!(await requireBoardCard(trx, workspaceId, cardId, { lock: true })))
				return false;
			const item = await findChecklistItem(trx, workspaceId, cardId, itemId);
			if (!item) return false;
			await deleteChecklistItem(trx, itemId);
			await recordActivity(trx, actor, workspaceId, "checklist_item_removed", {
				cardId,
				payload: { itemId, title: item.title },
			});
			return true;
		});
		if (!removed) return notFound(res);
		await announce(workspaceId, actor, cardId);
		res.status(204).end();
	},
);
