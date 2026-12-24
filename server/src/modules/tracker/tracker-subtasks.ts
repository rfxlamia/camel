// #476: a Task's Subtasks. `/work-items/:key/subtasks` reaches these routes too.
import { type Response, Router } from "express";
import { z } from "zod";
import { reopenAncestorsField } from "../../lib/ancestor-reopening.js";
import { publishReopenedAncestors } from "../../lib/ancestor-reopening-events.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { publishEvent } from "../../realtime.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { cardTitleField, parseTrackerKey } from "./tracker-schemas.js";
import { createSubtask, listSubtasks } from "./tracker-subtask-store.js";

export const trackerSubtasksRouter = Router({ mergeParams: true });

const subtasksPath = "/tracker/items/:key/subtasks";
const createBody = z.strictObject({
	title: cardTitleField,
	reopenAncestors: reopenAncestorsField,
});

function sendParentRefusal(res: Response, kind: "not_found" | "is_subtask") {
	return kind === "not_found"
		? res.status(404).json({ error: "task not found" })
		: sendValidationError(res, {
				error: "A Subtask cannot have Subtasks of its own.",
			});
}

trackerSubtasksRouter.get(
	subtasksPath,
	requireWorkspaceMember,
	async (req, res) => {
		const key = parseTrackerKey(req.params.key);
		if (!key.ok) return sendValidationError(res, key.body);
		const result = await listSubtasks(
			req.workspace!.workspaceId,
			key.data.keyNumber,
		);
		if (result.kind !== "ok") return sendParentRefusal(res, result.kind);
		res.json({ subtasks: result.subtasks });
	},
);

trackerSubtasksRouter.post(
	subtasksPath,
	requireWorkspaceMember,
	async (req, res) => {
		const key = parseTrackerKey(req.params.key);
		if (!key.ok) return sendValidationError(res, key.body);
		const body = parseWith(createBody, req.body);
		if (!body.ok) return sendValidationError(res, body.body);
		const { workspaceId } = req.workspace!;
		const actor = req.user!;

		const outcome = await createSubtask({
			actor,
			workspaceId,
			parentKeyNumber: key.data.keyNumber,
			title: body.data.title,
			reopenAncestors: body.data.reopenAncestors,
		});
		if ("kind" in outcome) return sendParentRefusal(res, outcome.kind);
		if (!outcome.ok) return res.status(409).json(outcome.body);
		const { result, reopened } = outcome;
		switch (result.kind) {
			case "not_found":
			case "is_subtask":
				return sendParentRefusal(res, result.kind);
			case "invalid":
				return sendValidationError(res, { error: result.error });
			case "conflict":
				return res.status(409).json({ error: result.error });
			case "ok":
				await publishReopenedAncestors(workspaceId, actor, reopened);
				await publishEvent(workspaceId, {
					type: "card.created",
					actor,
					cardId: result.id,
					payload: { key: result.item.key, parentId: result.parentId },
				});
				return res.status(201).json(result.item);
		}
	},
);
