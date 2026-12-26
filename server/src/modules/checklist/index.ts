import { type Request, type Response, Router } from "express";
import type { AuthUser } from "../../auth.js";
import { db } from "../../db/kysely.js";
import { recordActivity } from "../../lib/helpers.js";
import { logger } from "../../lib/logger.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { publishEvent } from "../../realtime.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { lockBoardCard, requireBoardCard } from "../board/index.js";
import {
	bumpCardVersion,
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
	deleteChecklistItemBody,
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

/** Same body as a stale card PATCH, so the client handles both alike. */
const versionConflict = (res: Response) =>
	res.status(409).json({
		error: "Someone else updated this card first.",
		code: "version_conflict",
	});

const CONFLICT = "conflict" as const;

checklistRouter.get(
	"/cards/:cardId/checklist",
	requireWorkspaceMember,
	async (req: Request, res: Response) => {
		const cardId = idFrom(checklistCardIdParam, req.params.cardId, res);
		if (cardId === null) return;
		const workspaceId = req.workspace!.workspaceId;
		// One snapshot, so cardVersion is the version these items belong to:
		// a client sends it with its next write and gets a 409 if a teammate
		// changed the card since.
		const found = await db
			.transaction()
			.setIsolationLevel("repeatable read")
			.execute(async (trx) => {
				const card = await requireBoardCard(trx, workspaceId, cardId);
				if (!card) return null;
				const items = await listChecklistItems(trx, workspaceId, cardId);
				return {
					items,
					cardVersion: card.version,
					...(card.archived && { projectArchived: true }),
				};
			});
		if (!found) return notFound(res);
		res.json(found);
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
		const result = await db.transaction().execute(async (trx) => {
			const card = await lockBoardCard(trx, workspaceId, cardId);
			if (!card) return null;
			if (card.version !== parsed.data.version) return CONFLICT;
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
			const cardVersion = await bumpCardVersion(trx, cardId);
			return { ...created, cardVersion };
		});
		if (!result) return notFound(res);
		if (result === CONFLICT) return versionConflict(res);
		await announce(workspaceId, actor, cardId);
		res.status(201).json(result);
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
		const { version, ...patch } = parsed.data;
		const result = await db.transaction().execute(async (trx) => {
			const card = await lockBoardCard(trx, workspaceId, cardId);
			if (!card) return null;
			const before = await findChecklistItem(trx, workspaceId, cardId, itemId);
			if (!before) return null;
			if (card.version !== version) return CONFLICT;
			const updated = await updateChecklistItem(trx, itemId, patch);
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
			// A no-op PATCH changes nothing, so the card keeps its version.
			const changed =
				updated.title !== before.title || updated.done !== before.done;
			const cardVersion = changed
				? await bumpCardVersion(trx, cardId)
				: card.version;
			return { ...updated, cardVersion };
		});
		if (!result) return notFound(res);
		if (result === CONFLICT) return versionConflict(res);
		await announce(workspaceId, actor, cardId);
		res.json(result);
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
		const parsed = parseWith(deleteChecklistItemBody, req.body ?? {});
		if (!parsed.ok) return sendValidationError(res, parsed.body);
		const workspaceId = req.workspace!.workspaceId;
		const actor = req.user!;
		const result = await db.transaction().execute(async (trx) => {
			const card = await lockBoardCard(trx, workspaceId, cardId);
			if (!card) return null;
			const item = await findChecklistItem(trx, workspaceId, cardId, itemId);
			if (!item) return null;
			if (card.version !== parsed.data.version) return CONFLICT;
			await deleteChecklistItem(trx, itemId);
			await recordActivity(trx, actor, workspaceId, "checklist_item_removed", {
				cardId,
				payload: { itemId, title: item.title },
			});
			return { cardVersion: await bumpCardVersion(trx, cardId) };
		});
		if (!result) return notFound(res);
		if (result === CONFLICT) return versionConflict(res);
		await announce(workspaceId, actor, cardId);
		res.json(result);
	},
);
