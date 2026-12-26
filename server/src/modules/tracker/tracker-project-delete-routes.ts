// Deleting a project, keeping its work or with it (#564), and the preview of both,
// for a customized one also of the columns its cards move to (#472).
import { Router } from "express";
import { z } from "zod";
import { db } from "../../db/kysely.js";
import { reopenManyAncestorsField } from "../../lib/ancestor-reopening.js";
import { moveColumnsField } from "../../lib/column-mapping.js";
import { confirmMoveField } from "../../lib/project-move.js";
import { retryWhileBusy, TASKS_BUSY } from "../../lib/retry-while-busy.js";
import { shareWorkspaceLock } from "../../lib/workspace-mutation-lock.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { publishEvent } from "../../realtime.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { announceMappedMoves } from "../board/index.js";
import { checkCanEditSettings } from "../settings/index.js";
import { announceRemoved } from "./tracker-announce.js";
import { deleteProjectTransaction } from "./tracker-project-delete.js";
import { readProjectDeletion } from "./tracker-project-deletion-read.js";
import { projectIdParam } from "./tracker-schemas.js";

export const trackerProjectDeleteRouter = Router({ mergeParams: true });

const FORBIDDEN = { error: "Only Owners and Admins can delete a project." };
const CHANGED = {
	error: "Look at what deleting this project does before you confirm it.",
	code: "project_delete",
};

const deleteBody = z.object({
	work: z
		.enum(["keep", "trash"], { error: "work must be keep or trash" })
		.optional(),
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
		const result = await retryWhileBusy(() =>
			db.transaction().execute(async (trx) => {
				await shareWorkspaceLock(trx, workspaceId);
				const project = await trx
					.selectFrom("tracker_projects")
					.select(["id", "archived_at", "time_estimates_enabled"])
					.where("id", "=", projectId.data)
					.where("workspace_id", "=", workspaceId)
					.where("deleted_at", "is", null)
					.executeTakeFirst();
				if (!project) return { status: 404, body: { error: "Not found" } };
				if (!checkCanEditSettings(role).allowed) {
					return { status: 403, body: FORBIDDEN };
				}
				const read = await readProjectDeletion(trx, workspaceId, project);
				return { status: 200, body: read.preview };
			}),
		);
		if ("kind" in result) return res.status(409).json(TASKS_BUSY);
		res.status(result.status).json(result.body);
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

		const outcome = await deleteProjectTransaction({
			workspaceId,
			actor,
			role,
			projectId: parsedProjectId.data,
			choices: body.data,
		});

		switch (outcome.kind) {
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
				return res.status(409).json({ ...CHANGED, ...outcome.preview });
			case "bad_columns":
				return sendValidationError(res, { error: outcome.error });
			case "agent_board":
				return res.status(409).json({
					error:
						"Work on an agent board cannot go to Trash with this project. Take it off the board first, or keep the work.",
					code: "agent_board",
				});
			case "busy":
				return res.status(409).json(TASKS_BUSY);
			case "refused":
				return res.status(409).json(outcome.body);
		}

		await announceMappedMoves(workspaceId, actor, outcome.mapped);
		await announceRemoved(workspaceId, actor, outcome.removed);
		await publishEvent(workspaceId, {
			type: "tracker.project.deleted",
			actor,
		});
		for (const cardId of outcome.releasedCardIds) {
			await publishEvent(workspaceId, {
				type: "card.updated",
				actor,
				cardId,
			});
		}

		res.status(204).end();
	},
);
