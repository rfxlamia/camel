import { type RequestHandler, Router } from "express";
import { z } from "zod";
import { db } from "../../db/kysely.js";
import { lookupMembership } from "../../lib/helpers.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { positiveIdParam, workspaceIdParam } from "../../validators/schemas.js";
import {
	listAgingItems,
	listMemberOpenItems,
	listOverdueItems,
} from "./workload-items.js";
import { getWorkspaceWorkload } from "./workload-query.js";

const workloadParams = z.object({ workspaceId: workspaceIdParam });
const memberItemsParams = z.object({
	workspaceId: workspaceIdParam,
	userId: positiveIdParam("userId must be an integer"),
});

/** Validate route params up front so the 400 carries fieldErrors. */
function validateParams(schema: z.ZodType): RequestHandler {
	return (req, res, next) => {
		const parsed = parseWith(schema, req.params, { fieldErrors: true });
		if (!parsed.ok) return sendValidationError(res, parsed.body);
		next();
	};
}

export const workloadRouter = Router({ mergeParams: true });

workloadRouter.get(
	"/workload",
	validateParams(workloadParams),
	requireWorkspaceMember,
	async (req, res) => {
		res.json(await getWorkspaceWorkload(db, req.workspace!.workspaceId));
	},
);

/** Items behind the Dashboard's attention counts; each count is its list's length. */
workloadRouter.get(
	"/workload/attention",
	validateParams(workloadParams),
	requireWorkspaceMember,
	async (req, res) => {
		const { workspaceId } = req.workspace!;
		const now = new Date();
		const [aging, overdue] = await Promise.all([
			listAgingItems(db, workspaceId, now),
			listOverdueItems(db, workspaceId, now),
		]);
		res.json({ aging, overdue });
	},
);

workloadRouter.get(
	"/workload/members/:userId/items",
	validateParams(memberItemsParams),
	requireWorkspaceMember,
	async (req, res) => {
		const { workspaceId } = req.workspace!;
		const userId = Number(req.params.userId);
		// Same body as the viewer 404, so probes learn nothing about users.
		if (!(await lookupMembership(userId, workspaceId))) {
			return res.status(404).json({ error: "Not found" });
		}
		const items = await listMemberOpenItems(db, workspaceId, userId);
		res.json({ items });
	},
);
