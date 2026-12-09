import { Router } from "express";
import { pool } from "../../db/pool.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { positiveIdParam } from "../../validators/schemas.js";
import { listStars, setStar } from "./starred-data.js";

export const starredRouter = Router({ mergeParams: true });
starredRouter.use("/stars", requireWorkspaceMember);
starredRouter.get("/stars", async (req, res) => {
	res.json(await listStars(pool, req.user!.id, req.workspace!.workspaceId));
});
for (const method of ["put", "delete"] as const) {
	starredRouter[method]("/stars/:kind/:targetId", async (req, res) => {
		const target = parseWith(
			positiveIdParam("Invalid target ID"),
			req.params.targetId,
		);
		if (!target.ok) return sendValidationError(res, target.body);
		const kind = req.params.kind;
		if (kind !== "board" && kind !== "project" && kind !== "task")
			return sendValidationError(res, { error: "Invalid star kind" });
		const ok = await setStar(
			pool,
			req.user!.id,
			req.workspace!.workspaceId,
			kind,
			target.data,
			method === "put",
		);
		if (!ok) return res.status(404).json({ error: "Not found" });
		res.status(204).end();
	});
}
