import type { Request, Response } from "express";
import { formatKey } from "../../core/tracker-key.js";
import { db } from "../../db/kysely.js";
import {
	reopenAncestorsField,
	runWithAncestors,
} from "../../lib/ancestor-reopening.js";
import { moveColumnsField } from "../../lib/column-mapping.js";
import { confirmMoveField, projectMoveAnswer } from "../../lib/project-move.js";
import { findBoardCardByKeyNumber } from "../../lib/work-item-response.js";
import { publishEvent } from "../../realtime.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { optionalVersion } from "../../validators/schemas.js";
import { announceMappedMoves } from "../board/index.js";
import { workspacePrefix } from "./tracker-item-create-queries.js";
import {
	findColumnlessItem,
	loadMutationResponse,
} from "./tracker-item-merged-queries.js";
import { updateBoardCardViaTracker } from "./tracker-item-update-board.js";
import { parseTrackerUpdateBody } from "./tracker-item-update-parse.js";
import {
	isStatusOnlyUpdate,
	updateTrackerItemStatusOnly,
} from "./tracker-item-update-status.js";
import { writeTrackerUpdate } from "./tracker-item-update-write.js";
import { parseTrackerKey, trackerPatchColumnGuard } from "./tracker-schemas.js";

export async function updateTrackerItemHandler(req: Request, res: Response) {
	const { workspaceId } = req.workspace!;
	const actor = req.user!;
	const key = parseTrackerKey(req.params.key);
	if (!key.ok) return sendValidationError(res, key.body);
	const parsed = key.data;

	const body = req.body ?? {};
	const parsedVersion = parseWith(optionalVersion, body.version);
	if (!parsedVersion.ok) return sendValidationError(res, parsedVersion.body);
	const version = parsedVersion.data;
	const parsedReopen = parseWith(reopenAncestorsField, body.reopenAncestors);
	if (!parsedReopen.ok) return sendValidationError(res, parsedReopen.body);
	const reopenAncestors = parsedReopen.data;
	const confirmMove = parseWith(confirmMoveField, body.confirmMove);
	if (!confirmMove.ok) return sendValidationError(res, confirmMove.body);
	const moveColumns = parseWith(moveColumnsField, body.moveColumns);
	if (!moveColumns.ok) return sendValidationError(res, moveColumns.body);

	const prefix = await workspacePrefix(db, workspaceId);
	if (!prefix) return res.status(404).json({ error: "Not found" });

	const existing = await findColumnlessItem(db, workspaceId, parsed.keyNumber);
	if (!existing) {
		const boardCard = await findBoardCardByKeyNumber(
			db,
			workspaceId,
			parsed.keyNumber,
		);
		if (!boardCard) {
			return res.status(404).json({ error: "Not found" });
		}

		return updateBoardCardViaTracker(req, res, {
			boardCard,
			body,
			version,
			reopenAncestors,
			prefix,
			keyNumber: parsed.keyNumber,
		});
	}

	const columnGuard = parseWith(trackerPatchColumnGuard, body, {
		fieldErrors: true,
	});
	if (!columnGuard.ok) return sendValidationError(res, columnGuard.body);

	if (isStatusOnlyUpdate(body)) {
		return updateTrackerItemStatusOnly(req, res, {
			trackerItemId: existing.id,
			statusId: body.statusId,
			version,
			reopenAncestors,
			prefix,
			key: parsed,
		});
	}

	const parsedBody = await parseTrackerUpdateBody(body, workspaceId);
	if ("error" in parsedBody) {
		return sendValidationError(res, { error: parsedBody.error });
	}
	const outcome = await runWithAncestors({
		workspaceId,
		actor,
		subject:
			typeof parsedBody.setFields.epic_id === "number"
				? { epicId: parsedBody.setFields.epic_id }
				: { cardId: existing.id },
		confirmed: reopenAncestors,
		work: (trx) =>
			writeTrackerUpdate(trx, {
				workspaceId,
				actor,
				existing,
				parsed: parsedBody,
				statusId: typeof body.statusId === "number" ? body.statusId : undefined,
				version,
				confirmMove: confirmMove.data,
				moveColumns: moveColumns.data,
				reopenAncestors,
			}),
		succeeded: (written) => written.kind === "ok",
	});
	if (!outcome.ok) return res.status(409).json(outcome.body);
	const { result, reopened } = outcome;

	if (result.kind === "not_found") {
		return res.status(404).json({ error: "Not found" });
	}
	if (result.kind === "refused") {
		return sendValidationError(res, { error: result.error });
	}
	if (result.kind === "move") {
		return res.status(409).json(projectMoveAnswer(result.move));
	}
	if (result.kind === "conflict") {
		return res.status(409).json({
			error: "Someone else updated this item first.",
			code: "version_conflict",
		});
	}

	const item = await loadMutationResponse(db, {
		workspaceId,
		keyNumber: parsed.keyNumber,
		prefix,
		canonical: Boolean(req.canonicalWorkItemsRoute),
		redirectFrom:
			parsed.prefix !== prefix
				? formatKey(parsed.prefix, parsed.keyNumber)
				: undefined,
	});
	if (!item) return res.status(404).json({ error: "Not found" });
	await announceMappedMoves(workspaceId, actor, {
		moved: result.mapped.moved,
		reopened: [...reopened, ...result.mapped.reopened],
	});
	await publishEvent(workspaceId, {
		type: "tracker.updated",
		actor,
		trackerItemId: existing.id,
	});
	if (result.leftProject) {
		await publishEvent(workspaceId, { type: "tracker.project.updated", actor });
	}
	res.json(item);
}
