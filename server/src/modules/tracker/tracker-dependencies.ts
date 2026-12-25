// #406: finish-to-start links between tasks of one project.
import { type Request, Router } from "express";
import { z } from "zod";
import { db } from "../../db/kysely.js";
import { selectLiveLinks } from "../../lib/work-item-dependencies.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { publishEvent } from "../../realtime.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { positiveIdParam } from "../../validators/schemas.js";
import { addDependency, removeDependency } from "./tracker-dependency-store.js";
import { liveProject } from "./tracker-milestones.js";

export const trackerDependenciesRouter = Router({ mergeParams: true });

const MAX_ID = 2_147_483_647;

const idParam = (message: string) =>
	positiveIdParam(message).refine((id) => id <= MAX_ID, { error: message });
const projectParam = idParam("invalid project id");
const linkParams = z.object({
	projectId: projectParam,
	predecessorId: idParam("invalid task id"),
	successorId: idParam("invalid task id"),
});

const taskId = (field: string) => {
	const error = `${field} must be a task id`;
	return z
		.number({ error })
		.int({ error })
		.positive({ error })
		.max(MAX_ID, { error });
};
const linkBody = z
	.object(
		{
			predecessorId: taskId("predecessorId"),
			successorId: taskId("successorId"),
		},
		{ error: "predecessorId and successorId are required" },
	)
	.refine((link) => link.predecessorId !== link.successorId, {
		error: "A task can't depend on itself.",
	});

const dependenciesPath = "/tracker/projects/:projectId/dependencies";

const announce = (req: Request) =>
	publishEvent(req.workspace!.workspaceId, {
		type: "tracker.project.updated",
		actor: req.user!,
	});

trackerDependenciesRouter.get(
	dependenciesPath,
	requireWorkspaceMember,
	async (req, res) => {
		const projectId = parseWith(projectParam, req.params.projectId);
		if (!projectId.ok) return sendValidationError(res, projectId.body);
		const { workspaceId } = req.workspace!;
		if (!(await liveProject(db, workspaceId, projectId.data))) {
			return res.status(404).json({ error: "project not found" });
		}
		const links = await selectLiveLinks(db, projectId.data).execute();
		res.json({
			dependencies: links.map(({ predecessorId, successorId }) => ({
				predecessorId,
				successorId,
			})),
		});
	},
);

trackerDependenciesRouter.post(
	dependenciesPath,
	requireWorkspaceMember,
	async (req, res) => {
		const projectId = parseWith(projectParam, req.params.projectId);
		if (!projectId.ok) return sendValidationError(res, projectId.body);
		const link = parseWith(linkBody, req.body);
		if (!link.ok) return sendValidationError(res, link.body);

		const result = await addDependency({
			...link.data,
			projectId: projectId.data,
			workspaceId: req.workspace!.workspaceId,
			actor: req.user!,
		});
		switch (result.kind) {
			case "project_not_found":
				return res.status(404).json({ error: "project not found" });
			case "outside_project":
				return sendValidationError(res, {
					error: "Both tasks must be in this project.",
				});
			case "cycle":
				return res.status(409).json({
					error:
						"This link would create a loop: the second task already leads to the first.",
					code: "dependency_cycle",
				});
			case "busy":
				return res.status(409).json({
					error: "One of these tasks is being changed. Try again.",
					code: "tasks_busy",
				});
			case "exists":
				return res.json(link.data);
			case "added":
				await announce(req);
				return res.status(201).json(link.data);
		}
	},
);

trackerDependenciesRouter.delete(
	`${dependenciesPath}/:predecessorId/:successorId`,
	requireWorkspaceMember,
	async (req, res) => {
		const params = parseWith(linkParams, req.params);
		if (!params.ok) return sendValidationError(res, params.body);

		const result = await removeDependency({
			...params.data,
			workspaceId: req.workspace!.workspaceId,
			actor: req.user!,
		});
		if (result.kind === "project_not_found") {
			return res.status(404).json({ error: "project not found" });
		}
		if (result.kind === "not_found") {
			return res.status(404).json({ error: "dependency not found" });
		}
		await announce(req);
		res.status(204).end();
	},
);
