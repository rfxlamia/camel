// #412: named, immutable Timeline snapshots of a project. There is no route to
// change or delete one.
import { type Request, type Response, Router } from "express";
import { z } from "zod";
import { db } from "../../db/kysely.js";
import { shareWorkspaceLock } from "../../lib/workspace-mutation-lock.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { publishEvent } from "../../realtime.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { trimmedRequired } from "../../validators/schemas.js";
import {
	findBaseline,
	insertBaseline,
	listBaselines,
} from "./tracker-baseline-store.js";
import { workspacePrefix } from "./tracker-item-create-queries.js";
import {
	checkProjectManager,
	manageRefusal,
} from "./tracker-project-managers.js";
import { recordProjectActivity } from "./tracker-project-serialize.js";
import { projectIdParam, trackerIdParam } from "./tracker-schemas.js";

export const trackerBaselinesRouter = Router({ mergeParams: true });

const baselineIdParam = trackerIdParam("invalid baseline id");
const saveBody = z.object(
	{
		name: trimmedRequired("name is required").refine(
			(name) => name.length <= 100,
			{ error: "name must be 100 characters or fewer" },
		),
	},
	{ error: "name is required" },
);

const baselinesPath = "/tracker/projects/:projectId/baselines";

/** The project of the path, when it is live in this workspace. */
async function liveProject(workspaceId: number, projectId: number) {
	return db
		.selectFrom("tracker_projects")
		.select("id")
		.where("id", "=", projectId)
		.where("workspace_id", "=", workspaceId)
		.where("deleted_at", "is", null)
		.executeTakeFirst();
}

const notFound = (res: Response) =>
	res.status(404).json({ error: "Not found" });

trackerBaselinesRouter.get(
	baselinesPath,
	requireWorkspaceMember,
	async (req, res) => {
		const projectId = parseWith(projectIdParam, req.params.projectId);
		if (!projectId.ok) return sendValidationError(res, projectId.body);
		if (!(await liveProject(req.workspace!.workspaceId, projectId.data))) {
			return notFound(res);
		}
		res.json({ baselines: await listBaselines(db, projectId.data) });
	},
);

trackerBaselinesRouter.get(
	`${baselinesPath}/:id`,
	requireWorkspaceMember,
	async (req, res) => {
		const projectId = parseWith(projectIdParam, req.params.projectId);
		if (!projectId.ok) return sendValidationError(res, projectId.body);
		const id = parseWith(baselineIdParam, req.params.id);
		if (!id.ok) return sendValidationError(res, id.body);
		if (!(await liveProject(req.workspace!.workspaceId, projectId.data))) {
			return notFound(res);
		}
		const baseline = await findBaseline(db, projectId.data, id.data);
		if (!baseline) return notFound(res);
		res.json(baseline);
	},
);

async function saveBaseline(req: Request, projectId: number, name: string) {
	const { workspaceId, role } = req.workspace!;
	const actor = req.user!;
	return db.transaction().execute(async (trx) => {
		await shareWorkspaceLock(trx, workspaceId);
		const access = await checkProjectManager(
			trx,
			workspaceId,
			actor.id,
			role,
			projectId,
		);
		if (access !== "ok") return access;

		const baseline = await insertBaseline(trx, {
			workspaceId,
			projectId,
			prefix: (await workspacePrefix(trx, workspaceId))!,
			name,
			savedBy: actor.displayName,
		});
		if (!baseline) return "name_taken";

		const project = await trx
			.selectFrom("tracker_projects")
			.select("name")
			.where("id", "=", projectId)
			.executeTakeFirstOrThrow();
		await recordProjectActivity(
			trx,
			actor,
			workspaceId,
			"tracker_project_updated",
			{
				payload: { projectId, name: project.name, baselineSaved: name },
			},
		);
		return baseline;
	});
}

trackerBaselinesRouter.post(
	baselinesPath,
	requireWorkspaceMember,
	async (req, res) => {
		const projectId = parseWith(projectIdParam, req.params.projectId);
		if (!projectId.ok) return sendValidationError(res, projectId.body);
		const body = parseWith(saveBody, req.body);
		if (!body.ok) return sendValidationError(res, body.body);

		const result = await saveBaseline(req, projectId.data, body.data.name);
		if (result === "not_found") return notFound(res);
		if (result === "forbidden") {
			return res.status(403).json(manageRefusal("save baselines"));
		}
		if (result === "name_taken") {
			return res.status(409).json({
				error: "A baseline with this name already exists.",
				code: "name_taken",
			});
		}
		await publishEvent(req.workspace!.workspaceId, {
			type: "tracker.project.updated",
			actor: req.user!,
		});
		res.status(201).json(result);
	},
);
