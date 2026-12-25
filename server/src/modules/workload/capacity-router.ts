import { Router } from "express";
import { z } from "zod";
import { db } from "../../db/kysely.js";
import { checkActorCanManage, lookupMembership } from "../../lib/helpers.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { listWeeklyHours, setWeeklyMinutes } from "./capacity-store.js";
import {
	memberParams,
	validateParams,
	workloadParams,
} from "./validate-params.js";

const hoursBody = z.object({
	// Required: an empty body must not clear the hours.
	weeklyMinutes: z.number().int().min(0).max(10080).nullable(),
});

export const capacityRouter = Router({ mergeParams: true });

capacityRouter.get(
	"/workload/capacity",
	validateParams(workloadParams),
	requireWorkspaceMember,
	async (req, res) => {
		const { workspaceId } = req.workspace!;
		res.json({ members: await listWeeklyHours(db, workspaceId) });
	},
);

capacityRouter.put(
	"/workload/members/:userId/capacity",
	validateParams(memberParams),
	requireWorkspaceMember,
	async (req, res) => {
		const { workspaceId, role } = req.workspace!;
		// Only the predicate: the helper's own status is 404.
		if (!checkActorCanManage(role).allowed) {
			return res
				.status(403)
				.json({ error: "Only owners and admins set weekly hours" });
		}
		const userId = Number(req.params.userId);
		if (!(await lookupMembership(userId, workspaceId))) {
			return res.status(404).json({ error: "Not found" });
		}
		const body = parseWith(hoursBody, req.body, { fieldErrors: true });
		if (!body.ok) return sendValidationError(res, body.body);
		const { weeklyMinutes } = body.data;
		try {
			await setWeeklyMinutes(db, workspaceId, userId, weeklyMinutes);
		} catch (err) {
			// The member left between the check and the write.
			if ((err as { code?: string }).code !== "23503") throw err;
			return res.status(404).json({ error: "Not found" });
		}
		res.json({ userId, weeklyMinutes });
	},
);
