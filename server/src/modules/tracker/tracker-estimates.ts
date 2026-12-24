// #410: time estimates. `/work-items/:key/estimate` reaches these routes too.
import { type Request, type Response, Router } from "express";
import { z } from "zod";
import { formatKey } from "../../core/tracker-key.js";
import { db } from "../../db/kysely.js";
import { TASKS_BUSY } from "../../lib/retry-while-busy.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import {
	type EstimateActor,
	findEstimateItem,
	loadEstimate,
} from "./tracker-estimate-store.js";
import {
	type EstimateWriteRefusal,
	type EstimateWriteResult,
	savePart,
} from "./tracker-estimate-write.js";
import { publishItemUpdate } from "./tracker-item-changed.js";
import { workspacePrefix } from "./tracker-item-route-helpers.js";
import { manageRefusal } from "./tracker-project-managers.js";
import { parseTrackerKey, trackerIdParam } from "./tracker-schemas.js";

export const trackerEstimatesRouter = Router({ mergeParams: true });

const estimatePath = "/tracker/items/:key/estimate";
/** 9,999 hours and 59 minutes. */
const MAX_MINUTES = 599_999;

const userIdParam = trackerIdParam("invalid user id");
const minutesField = (name: string) => {
	const error = `${name} must be null or whole minutes from 0 to ${MAX_MINUTES}`;
	return z
		.number({ error })
		.int({ error })
		.min(0, { error })
		.max(MAX_MINUTES, { error })
		.nullable();
};
const partBody = z.strictObject({
	minutes: minutesField("minutes"),
	from: minutesField("from"),
});

const REFUSALS = {
	estimates_off: "Time estimates are off for this task's project.",
	adds_up_subtasks: "This task adds up its Subtasks. Estimate those instead.",
	estimate_changed: "Someone else changed this estimate first.",
} as const;

function sendRefusal(res: Response, refusal: EstimateWriteRefusal) {
	switch (refusal.kind) {
		case "not_found":
			return res.status(404).json({ error: "Not found" });
		case "forbidden":
			return res
				.status(403)
				.json(manageRefusal("change other people's estimates"));
		case "invalid":
			return sendValidationError(res, { error: refusal.error });
		case "refused":
			return res
				.status(409)
				.json({ error: REFUSALS[refusal.code], code: refusal.code });
	}
}

const actorOf = (req: Request): EstimateActor => ({
	user: req.user!,
	role: req.workspace!.role,
	workspaceId: req.workspace!.workspaceId,
});

/** Sends the new estimate, after telling others about it. */
async function sendWritten(
	req: Request,
	res: Response,
	result: EstimateWriteResult | { kind: "busy" },
) {
	if (result.kind === "busy") return res.status(409).json(TASKS_BUSY);
	if (result.kind !== "ok") return sendRefusal(res, result);
	const { item, estimate, changed } = result;
	if (changed) {
		const { workspaceId } = req.workspace!;
		const prefix = (await workspacePrefix(db, workspaceId))!;
		const publish = (id: number, onBoard: boolean, keyNumber: number) =>
			publishItemUpdate(
				workspaceId,
				req.user!,
				{ id, onBoard },
				{ key: formatKey(prefix, keyNumber) },
			);
		await publish(item.id, item.column_id !== null, item.keyNumber);
		// Its Task may add it up.
		const { parent } = item;
		if (parent) await publish(parent.id, parent.onBoard, parent.keyNumber);
	}
	return res.json(estimate);
}

trackerEstimatesRouter.get(
	estimatePath,
	requireWorkspaceMember,
	async (req, res) => {
		const key = parseTrackerKey(req.params.key);
		if (!key.ok) return sendValidationError(res, key.body);
		const actor = actorOf(req);
		const found = await findEstimateItem(db, actor, key.data.keyNumber);
		if (found.kind !== "ok") return sendRefusal(res, found);
		res.json(await loadEstimate(db, actor.workspaceId, found.item));
	},
);

trackerEstimatesRouter.put(
	`${estimatePath}/people/:userId`,
	requireWorkspaceMember,
	async (req, res) => {
		const key = parseTrackerKey(req.params.key);
		if (!key.ok) return sendValidationError(res, key.body);
		const userId = parseWith(userIdParam, req.params.userId);
		if (!userId.ok) return sendValidationError(res, userId.body);
		const body = parseWith(partBody, req.body);
		if (!body.ok) return sendValidationError(res, body.body);
		const result = await savePart(actorOf(req), {
			keyNumber: key.data.keyNumber,
			userId: userId.data,
			...body.data,
		});
		return sendWritten(req, res, result);
	},
);
