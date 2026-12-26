// Deleting a project, and for a customized one the preview of the columns its
// cards move to (#472).
import { Router } from "express";
import { z } from "zod";
import { db } from "../../db/kysely.js";
import { reopenManyAncestorsField } from "../../lib/ancestor-reopening.js";
import { moveColumnsField } from "../../lib/column-mapping.js";
import { confirmMoveField } from "../../lib/project-move.js";
import { shareWorkspaceLock } from "../../lib/workspace-mutation-lock.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { publishEvent } from "../../realtime.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { announceMappedMoves } from "../board/index.js";
import { checkCanEditSettings } from "../settings/index.js";
import { deleteProjectTransaction } from "./tracker-project-delete.js";
import { readColumnReturn } from "./tracker-project-delete-columns.js";
import { projectIdParam } from "./tracker-schemas.js";

export const trackerProjectDeleteRouter = Router({ mergeParams: true });

const FORBIDDEN = { error: "Only Owners and Admins can delete a project." };
const CHANGED = {
	error: "Choose where this project's cards go before deleting it.",
	code: "project_delete",
};

const deleteBody = z.object({
	confirm: confirmMoveField,
	moveColumns: moveColumnsField,
	reopenAncestors: reopenManyAncestorsField,
});

trackerProjectDeleteRouter.get(
	"/tracker/projects/:id/deletion",
	requireWorkspaceMember,
	async (req, res) => {
		const { workspaceId, role } = req.workspace!;
		const projectId = parseWith(projectIdParam, req.params.id);
		if (!projectId.ok) return sendValidationError(res, projectId.body);
		const result = await db.transaction().execute(async (trx) => {
			await shareWorkspaceLock(trx, workspaceId);
			const project = await trx
				.selectFrom("tracker_projects")
				.select("id")
				.where("id", "=", projectId.data)
				.where("workspace_id", "=", workspaceId)
				.where("deleted_at", "is", null)
				.executeTakeFirst();
			if (!project) return "not_found";
			if (!checkCanEditSettings(role).allowed) return "forbidden";
			const read = await readColumnReturn(trx, workspaceId, projectId.data);
			return read?.deletion ?? { token: "" };
		});
		if (result === "not_found") {
			return res.status(404).json({ error: "Not found" });
		}
		if (result === "forbidden") return res.status(403).json(FORBIDDEN);
		res.json(result);
	},
);

trackerProjectDeleteRouter.delete(
	"/tracker/projects/:id",
	requireWorkspaceMember,
	async (req, res) => {
		const { workspaceId, role } = req.workspace!;
		const actor = req.user!;

		const parsedProjectId = parseWith(projectIdParam, req.params.id);
		if (!parsedProjectId.ok) {
			return sendValidationError(res, parsedProjectId.body);
		}
		const body = parseWith(deleteBody, req.body ?? {});
		if (!body.ok) return sendValidationError(res, body.body);

		const released = await deleteProjectTransaction(
			workspaceId,
			actor,
			role,
			parsedProjectId.data,
			body.data,
		);

		switch (released.kind) {
			case "not_found":
				return res.status(404).json({ error: "Not found" });
			case "forbidden":
				return res.status(403).json(FORBIDDEN);
			case "sprint_running":
				return res.status(409).json({
					error: "End the running sprint before deleting this project.",
					code: "sprint_running",
				});
			case "preview":
				return res.status(409).json({ ...CHANGED, ...released.deletion });
			case "bad_columns":
				return sendValidationError(res, { error: released.error });
			case "refused":
				return res.status(409).json(released.body);
		}

		await announceMappedMoves(workspaceId, actor, released.mapped);
		await publishEvent(workspaceId, {
			type: "tracker.project.deleted",
			actor,
		});
		for (const cardId of released.releasedCardIds) {
			await publishEvent(workspaceId, {
				type: "card.updated",
				actor,
				cardId,
			});
		}

		res.status(204).end();
	},
);
