import { Router } from "express";
import { z } from "zod";
import { pool } from "../../db/pool.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { searchTargets } from "./search-data.js";
export const searchRouter = Router({ mergeParams: true });
const querySchema = z
	.string()
	.trim()
	.max(120, "Search is limited to 120 characters");
searchRouter.get("/search", requireWorkspaceMember, async (req, res) => {
	const parsed = parseWith(querySchema, req.query.q ?? "");
	if (!parsed.ok) return sendValidationError(res, parsed.body);
	res.json(
		await searchTargets(
			pool,
			req.user!.id,
			req.workspace!.workspaceId,
			parsed.data,
		),
	);
});
