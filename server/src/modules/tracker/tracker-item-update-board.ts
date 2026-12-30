import type { Request, Response } from "express";
import { z } from "zod";
import { applyBoardCardStatusChange } from "../../core/board-card-status-change.js";
import { formatKey } from "../../core/tracker-key.js";
import { db } from "../../db/kysely.js";
import { domainBus, EVENTS } from "../../events.js";
import {
	type ConfirmedAncestors,
	runWithAncestors,
} from "../../lib/ancestor-reopening.js";
import { publishReopenedAncestors } from "../../lib/ancestor-reopening-events.js";
import { publishEvent } from "../../realtime.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { patchBoardFields } from "../board/index.js";
import { resolveWorkItemByKey } from "./tracker-item-route-helpers.js";
import { statusIdField } from "./tracker-schemas.js";

const columnIdField = z.int().positive().max(2_147_483_647).optional();

type BoardCardUpdateContext = {
	boardCard: { id: number };
	body: Record<string, unknown>;
	version: number | undefined;
	reopenAncestors: ConfirmedAncestors;
	prefix: string;
	keyNumber: number;
};

/** Canonical field edits share the Board writer. Status changes also move the card. */
export async function updateBoardCardViaTracker(
	req: Request,
	res: Response,
	{
		boardCard,
		body,
		version,
		reopenAncestors,
		prefix,
		keyNumber,
	}: BoardCardUpdateContext,
) {
	const { workspaceId } = req.workspace!;
	const actor = req.user!;
	if (
		req.canonicalWorkItemsRoute &&
		!req.legacyTrackerPath &&
		!("statusId" in body)
	) {
		if ("columnId" in body || "column_id" in body)
			return sendValidationError(res, {
				error: "Column changes require a status or move.",
			});
		if ("endDate" in body && "dueDate" in body && body.endDate !== body.dueDate)
			return sendValidationError(res, {
				error: "endDate and dueDate must match.",
			});
		return patchBoardFields(
			req,
			res,
			boardCard.id,
			"endDate" in body ? { ...body, dueDate: body.endDate } : body,
		);
	}
	const allowedKeys = new Set([
		"version",
		"statusId",
		"columnId",
		"reopenAncestors",
	]);
	const bodyKeys = Object.keys(body).filter((key) => body[key] !== undefined);
	const hasOnlyStatus =
		bodyKeys.length > 0 &&
		bodyKeys.every((key) => allowedKeys.has(key)) &&
		body.statusId !== undefined;
	if (!hasOnlyStatus) {
		return res.status(409).json({
			error: "Board items must be updated via the card API.",
			code: "board_item_use_card_api",
		});
	}
	const parsedStatusId = parseWith(statusIdField, body.statusId);
	if (!parsedStatusId.ok) return sendValidationError(res, parsedStatusId.body);

	const parsedColumnId = parseWith(columnIdField, body.columnId, {
		message: "invalid column id",
	});
	if (!parsedColumnId.ok) return sendValidationError(res, parsedColumnId.body);

	const outcome = await runWithAncestors({
		workspaceId,
		actor,
		subject: { cardId: boardCard.id },
		confirmed: reopenAncestors,
		work: (trx) =>
			applyBoardCardStatusChange(trx, {
				workspaceId,
				actor,
				cardId: boardCard.id,
				targetStatusId: parsedStatusId.data,
				version,
				columnId: parsedColumnId.data,
				askColumn: true,
			}),
		succeeded: (changed) => changed.kind === "ok",
	});
	if (!outcome.ok) return res.status(409).json(outcome.body);
	const { result, reopened } = outcome;

	if (result.kind === "not_found") {
		return res.status(404).json({ error: "Not found" });
	}
	if (result.kind === "conflict") {
		return res.status(409).json({
			error: "Someone else updated this item first.",
			code: "version_conflict",
		});
	}
	if (result.kind === "invalid_status") {
		return sendValidationError(res, { error: "invalid status" });
	}
	if (result.kind === "unmappable") {
		return res.status(409).json({
			error: result.statusName
				? `No column of this workflow has the status "${result.statusName}".`
				: "This status cannot be mapped to the current board columns.",
			code: "status_column_unmappable",
		});
	}
	if (result.kind === "column_mismatch") {
		return res.status(409).json({
			error: "That column does not have this status. Reload and try again.",
			code: "column_status_mismatch",
		});
	}
	if (result.kind === "column_choice") {
		return res.status(409).json({
			error: "More than one column has this status. Choose one.",
			code: "column_choice",
			columns: result.columns,
		});
	}
	if (result.kind === "wip") {
		return res.status(409).json({
			error: "WIP limit reached for this column",
			reason: result.reason,
		});
	}

	await publishReopenedAncestors(workspaceId, actor, reopened);
	const key = formatKey(prefix, keyNumber);
	await publishEvent(workspaceId, {
		type: result.moved ? "card.moved" : "card.updated",
		actor,
		cardId: boardCard.id,
		payload: { key },
	});

	if (result.addedSignableAssignee != null) {
		domainBus.emit(EVENTS.CARD_ASSIGNED, {
			type: EVENTS.CARD_ASSIGNED,
			workspaceId,
			actorId: actor.id,
			payload: {
				cardId: boardCard.id,
				assigneeId: result.addedSignableAssignee,
				cardTitle: result.cardTitle,
				actorDisplayName: actor.displayName,
			},
		});
	}

	const item = await resolveWorkItemByKey(db, workspaceId, keyNumber, prefix);
	if (!item) return res.status(404).json({ error: "Not found" });
	return res.json(item);
}
