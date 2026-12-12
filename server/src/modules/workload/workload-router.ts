import { Router } from "express";
import { z } from "zod";
import { db } from "../../db/kysely.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { workspaceIdParam } from "../../validators/schemas.js";
import { getWorkspaceWorkload } from "./workload-query.js";

const workloadParams = z.object({ workspaceId: workspaceIdParam });

export const workloadRouter = Router({ mergeParams: true });

workloadRouter.get(
	"/workload",
	(req, res, next) => {
		// Validate up front so the 400 carries fieldErrors like body validation.
		const parsed = parseWith(workloadParams, req.params, {
			fieldErrors: true,
		});
		if (!parsed.ok) return sendValidationError(res, parsed.body);
		next();
	},
	requireWorkspaceMember,
	async (req, res) => {
		res.json(await getWorkspaceWorkload(db, req.workspace!.workspaceId));
	},
);
