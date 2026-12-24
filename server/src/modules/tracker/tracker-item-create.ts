import type { Request, Response } from "express";
import { db } from "../../db/kysely.js";
import {
	reopenAncestorsField,
	runWithAncestors,
} from "../../lib/ancestor-reopening.js";
import { publishReopenedAncestors } from "../../lib/ancestor-reopening-events.js";
import { logger } from "../../lib/logger.js";
import { parseDateRange } from "../../lib/tracker-item-parsers.js";
import { requestedEpicId } from "../../lib/work-item-epic.js";
import { legacyTrackerItemResponse } from "../../lib/work-item-response.js";
import { publishEvent } from "../../realtime.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { workspacePrefix } from "./tracker-item-create-queries.js";
import {
	type CreateInput,
	createTrackerItem,
} from "./tracker-item-create-write.js";
import { titleField } from "./tracker-schemas.js";

export async function createTrackerItemHandler(req: Request, res: Response) {
	const { workspaceId } = req.workspace!;
	const actor = req.user!;
	const body = (req.body ?? {}) as Record<string, unknown>;
	const parsedTitle = parseWith(titleField, body.title);
	if (!parsedTitle.ok) return sendValidationError(res, parsedTitle.body);
	const title = parsedTitle.data;
	const reopenAncestors = parseWith(reopenAncestorsField, body.reopenAncestors);
	if (!reopenAncestors.ok) {
		return sendValidationError(res, reopenAncestors.body);
	}
	const prefix = await workspacePrefix(db, workspaceId);
	if (!prefix) return res.status(404).json({ error: "Not found" });
	const dates =
		"startDate" in body || "endDate" in body
			? parseDateRange(body)
			: { startDate: null, endDate: null };
	const input: CreateInput = {
		workspaceId,
		actor,
		body,
		title,
		description: typeof body.description === "string" ? body.description : "",
		prefix,
		dates,
	};
	const outcome = await runWithAncestors({
		workspaceId,
		actor,
		subject: { epicId: requestedEpicId(body.epicId) },
		confirmed: reopenAncestors.data,
		workspaceLock: "exclusive",
		work: (trx) => createTrackerItem(trx, input),
		succeeded: (created) => created.kind === "created",
	});
	if (!outcome.ok) return res.status(409).json(outcome.body);
	const { result, reopened } = outcome;
	if (result.kind === "conflict")
		return res
			.status(409)
			.json({ error: result.error, ...(result.code && { code: result.code }) });
	if (result.kind === "invalid") {
		return sendValidationError(res, {
			error: "Some task fields are invalid",
			fieldErrors: result.fieldErrors,
		});
	}
	await publishReopenedAncestors(workspaceId, actor, reopened);
	try {
		await publishEvent(workspaceId, {
			type: "card.created",
			actor,
			cardId: result.id,
			payload: { key: result.item.key },
		});
	} catch (error) {
		logger.error({ err: error }, "Failed to publish card.created event");
	}
	return res
		.status(201)
		.json(
			legacyTrackerItemResponse(
				result.item,
				Boolean(req.canonicalWorkItemsRoute && !req.legacyTrackerPath),
			),
		);
}
