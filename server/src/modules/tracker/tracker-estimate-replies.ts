// #410: what the time estimate routes share: who asks, and how they refuse.
import type { Request, Response } from "express";
import { sendValidationError } from "../../validators/http.js";
import type { EstimateActor } from "./tracker-estimate-store.js";
import { manageRefusal } from "./tracker-project-managers.js";

/** 9,999 hours and 59 minutes. */
export const MAX_MINUTES = 599_999;

const REFUSALS = {
	estimates_off: "Time estimates are off for this task's project.",
	adds_up_subtasks: "This task adds up its Subtasks. Estimate those instead.",
	estimate_changed: "Someone else changed this estimate first.",
	not_asked: "You are no longer asked to estimate this.",
	sprints_off: "Sprint planning is off for this project.",
	sprint_ended: "This sprint has ended and cannot change.",
} as const;

export type EstimateReplyRefusal =
	| { kind: "not_found" | "forbidden" }
	| { kind: "refused"; code: keyof typeof REFUSALS }
	| { kind: "invalid"; error: string; field?: string };

/** `action` completes "Only … can …" for someone who may not. */
export function sendRefusal(
	res: Response,
	refusal: EstimateReplyRefusal,
	action = "change other people's estimates",
) {
	switch (refusal.kind) {
		case "not_found":
			return res.status(404).json({ error: "Not found" });
		case "forbidden":
			return res.status(403).json(manageRefusal(action));
		case "invalid": {
			const { error, field } = refusal;
			return sendValidationError(
				res,
				field ? { error, fieldErrors: { [field]: error } } : { error },
			);
		}
		case "refused":
			return res
				.status(409)
				.json({ error: REFUSALS[refusal.code], code: refusal.code });
	}
}

export const actorOf = (req: Request): EstimateActor => ({
	user: req.user!,
	role: req.workspace!.role,
	workspaceId: req.workspace!.workspaceId,
});
