import type { Request, Response } from "express";
import { formatKey } from "../../core/tracker-key.js";
import { db } from "../../db/kysely.js";
import { TASKS_BUSY } from "../../lib/retry-while-busy.js";
import { publishEvent } from "../../realtime.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { loadMutationResponse } from "./tracker-item-merged-queries.js";
import { resolveNeighborKeyNumber } from "./tracker-item-reorder.js";
import { workspacePrefix } from "./tracker-item-route-helpers.js";
import { parseTrackerKey } from "./tracker-schemas.js";
import { taskSprintBody } from "./tracker-sprint-schemas.js";
import { SPRINT_REFUSALS } from "./tracker-sprints.js";
import {
	moveTaskInSprint,
	TASK_SPRINT_REFUSALS,
} from "./tracker-task-sprint-write.js";

/** Any member plans Tasks: into a sprint, out of it, or in another order. */
export async function moveTaskInSprintHandler(req: Request, res: Response) {
	const { workspaceId } = req.workspace!;
	const actor = req.user!;
	const key = parseTrackerKey(req.params.key);
	if (!key.ok) return sendValidationError(res, key.body);
	const { keyNumber, prefix: usedPrefix } = key.data;
	const body = parseWith(taskSprintBody, req.body, { fieldErrors: true });
	if (!body.ok) return sendValidationError(res, body.body);
	const { version, sprintId, fromSprintId, beforeKey, afterKey } = body.data;

	const prefix = await workspacePrefix(db, workspaceId);
	if (!prefix) return res.status(404).json({ error: "Not found" });
	const neighbor = (neighborKey: string | undefined) =>
		neighborKey === undefined
			? undefined
			: resolveNeighborKeyNumber(neighborKey, prefix);
	const beforeKeyNumber = neighbor(beforeKey);
	const afterKeyNumber = neighbor(afterKey);
	if (beforeKeyNumber === null || afterKeyNumber === null) {
		return sendValidationError(res, { error: "invalid neighbor key" });
	}

	const result = await moveTaskInSprint({
		workspaceId,
		actor,
		keyNumber,
		version,
		sprintId,
		fromSprintId,
		beforeKeyNumber,
		afterKeyNumber,
	});
	switch (result.kind) {
		case "not_found":
			return res.status(404).json({ error: "Not found" });
		case "invalid":
			return sendValidationError(res, {
				error: TASK_SPRINT_REFUSALS[result.reason],
			});
		case "refused":
			return res.status(409).json({
				error:
					result.code === "version_conflict"
						? "Someone else updated this task first."
						: SPRINT_REFUSALS[result.code],
				code: result.code,
			});
		case "busy":
			return res.status(409).json(TASKS_BUSY);
	}

	const { cardId, onBoard, changed, rebalanced } = result;
	if (changed) {
		await publishEvent(workspaceId, {
			...(onBoard
				? { type: "card.updated", cardId }
				: { type: "tracker.updated", trackerItemId: cardId }),
			actor,
			payload: {
				key: formatKey(prefix, keyNumber),
				// Respacing moved other Tasks too, so live lists must reload.
				...(rebalanced && { rebalanced: true }),
			},
		});
	}
	const item = await loadMutationResponse(db, {
		workspaceId,
		keyNumber,
		prefix,
		canonical: Boolean(req.canonicalWorkItemsRoute),
		redirectFrom:
			usedPrefix !== prefix ? formatKey(usedPrefix, keyNumber) : undefined,
	});
	if (!item) return res.status(404).json({ error: "Not found" });
	res.json(item);
}
