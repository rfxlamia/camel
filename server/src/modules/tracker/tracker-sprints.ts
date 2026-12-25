// #409: sprints of a project that plans in short cycles.
import { type Request, type Response, Router } from "express";
import { TASKS_BUSY } from "../../lib/retry-while-busy.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { publishEvent } from "../../realtime.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { manageRefusal } from "./tracker-project-managers.js";
import { trackerIdParam } from "./tracker-schemas.js";
import { sprintBurndown } from "./tracker-sprint-burndown-read.js";
import { endSprint } from "./tracker-sprint-end.js";
import { sprintHistory } from "./tracker-sprint-history.js";
import { sprintReport } from "./tracker-sprint-report.js";
import {
	listOpenSprints,
	listSprints,
	type SprintActor,
	type SprintRefusal,
	type SprintRefusalCode,
} from "./tracker-sprint-rows.js";
import {
	sprintCreateBody,
	sprintEndBody,
	sprintIdParam,
	sprintUpdateBody,
	sprintVersionBody,
} from "./tracker-sprint-schemas.js";
import { startSprint } from "./tracker-sprint-start.js";
import {
	createSprint,
	deleteSprint,
	updateSprint,
} from "./tracker-sprint-store.js";
import { sprintTrends } from "./tracker-sprint-trends.js";

export const trackerSprintsRouter = Router({ mergeParams: true });

const projectParam = trackerIdParam("invalid project id");
const sprintsPath = "/tracker/projects/:projectId/sprints";
const sprintPath = "/tracker/sprints/:id";

export const SPRINT_REFUSALS: Record<SprintRefusalCode, string> = {
	sprints_off: "Sprint planning is off for this project.",
	sprint_ended: "This sprint has ended and cannot change.",
	sprint_running: "A running sprint cannot be deleted. End it instead.",
	already_started: "This sprint has already started.",
	not_running: "This sprint is not running.",
	bad_destination: "That sprint can no longer take tasks. Choose another.",
	another_running: "Another sprint is running. End it first.",
	version_conflict: "Someone else updated this sprint first.",
};

function sendRefusal(res: Response, refusal: SprintRefusal) {
	switch (refusal.kind) {
		case "not_found":
			return res.status(404).json({ error: "Not found" });
		case "forbidden":
			return res
				.status(403)
				.json(manageRefusal("change this project's sprints"));
		case "refused":
			return res
				.status(409)
				.json({ error: SPRINT_REFUSALS[refusal.code], code: refusal.code });
		case "invalid":
			return sendValidationError(res, {
				error: refusal.error,
				fieldErrors: { [refusal.field]: refusal.error },
			});
	}
}

const actorOf = (req: Request): SprintActor => ({
	user: req.user!,
	role: req.workspace!.role,
	workspaceId: req.workspace!.workspaceId,
});

const announce = (req: Request) =>
	publishEvent(req.workspace!.workspaceId, {
		type: "tracker.project.updated",
		actor: req.user!,
	});

trackerSprintsRouter.get(
	"/tracker/sprints",
	requireWorkspaceMember,
	async (req, res) => {
		res.json({ sprints: await listOpenSprints(req.workspace!.workspaceId) });
	},
);

trackerSprintsRouter.get(
	sprintsPath,
	requireWorkspaceMember,
	async (req, res) => {
		const projectId = parseWith(projectParam, req.params.projectId);
		if (!projectId.ok) return sendValidationError(res, projectId.body);
		const sprints = await listSprints(
			req.workspace!.workspaceId,
			projectId.data,
		);
		if (!sprints) return sendRefusal(res, { kind: "not_found" });
		res.json({ sprints });
	},
);

trackerSprintsRouter.post(
	sprintsPath,
	requireWorkspaceMember,
	async (req, res) => {
		const projectId = parseWith(projectParam, req.params.projectId);
		if (!projectId.ok) return sendValidationError(res, projectId.body);
		const body = parseWith(sprintCreateBody, req.body, { fieldErrors: true });
		if (!body.ok) return sendValidationError(res, body.body);
		const result = await createSprint(actorOf(req), projectId.data, body.data);
		if (result.kind !== "ok") return sendRefusal(res, result);
		await announce(req);
		res.status(201).json(result.sprint);
	},
);

trackerSprintsRouter.patch(
	sprintPath,
	requireWorkspaceMember,
	async (req, res) => {
		const id = parseWith(sprintIdParam, req.params.id);
		if (!id.ok) return sendValidationError(res, id.body);
		const body = parseWith(sprintUpdateBody, req.body, { fieldErrors: true });
		if (!body.ok) return sendValidationError(res, body.body);
		const result = await updateSprint(actorOf(req), id.data, body.data);
		if (result.kind !== "ok") return sendRefusal(res, result);
		if (result.changed) await announce(req);
		res.json(result.sprint);
	},
);

trackerSprintsRouter.delete(
	sprintPath,
	requireWorkspaceMember,
	async (req, res) => {
		const id = parseWith(sprintIdParam, req.params.id);
		if (!id.ok) return sendValidationError(res, id.body);
		const body = parseWith(sprintVersionBody, req.body);
		if (!body.ok) return sendValidationError(res, body.body);
		const result = await deleteSprint(actorOf(req), id.data, body.data.version);
		if (result.kind === "busy") return res.status(409).json(TASKS_BUSY);
		if (result.kind !== "ok") return sendRefusal(res, result);
		await announce(req);
		res.status(204).end();
	},
);

trackerSprintsRouter.post(
	`${sprintPath}/start`,
	requireWorkspaceMember,
	async (req, res) => {
		const id = parseWith(sprintIdParam, req.params.id);
		if (!id.ok) return sendValidationError(res, id.body);
		const body = parseWith(sprintVersionBody, req.body);
		if (!body.ok) return sendValidationError(res, body.body);
		const result = await startSprint(actorOf(req), id.data, body.data.version);
		if (result.kind === "busy") return res.status(409).json(TASKS_BUSY);
		if (result.kind !== "ok") return sendRefusal(res, result);
		await announce(req);
		res.json(result.sprint);
	},
);

trackerSprintsRouter.post(
	`${sprintPath}/end`,
	requireWorkspaceMember,
	async (req, res) => {
		const id = parseWith(sprintIdParam, req.params.id);
		if (!id.ok) return sendValidationError(res, id.body);
		const body = parseWith(sprintEndBody, req.body);
		if (!body.ok) return sendValidationError(res, body.body);
		const result = await endSprint(actorOf(req), id.data, body.data);
		if (result.kind === "busy") return res.status(409).json(TASKS_BUSY);
		if (result.kind !== "ok") return sendRefusal(res, result);
		await announce(req);
		const { kind: _kind, ...ended } = result;
		res.json(ended);
	},
);

/** What the project's ended sprints finished (#413). Any member reads it. */
trackerSprintsRouter.get(
	"/tracker/projects/:projectId/sprint-trends",
	requireWorkspaceMember,
	async (req, res) => {
		const projectId = parseWith(projectParam, req.params.projectId);
		if (!projectId.ok) return sendValidationError(res, projectId.body);
		const trends = await sprintTrends(
			req.workspace!.workspaceId,
			projectId.data,
		);
		if (!trends) return sendRefusal(res, { kind: "not_found" });
		res.json(trends);
	},
);

/** Any member reads it, also while sprint planning is off. */
trackerSprintsRouter.get(
	`${sprintPath}/history`,
	requireWorkspaceMember,
	async (req, res) => {
		const id = parseWith(sprintIdParam, req.params.id);
		if (!id.ok) return sendValidationError(res, id.body);
		const history = await sprintHistory(req.workspace!.workspaceId, id.data);
		if (!history) return sendRefusal(res, { kind: "not_found" });
		res.json(history);
	},
);

/** What remained day by day (#413), of a running or ended sprint. */
trackerSprintsRouter.get(
	`${sprintPath}/burndown`,
	requireWorkspaceMember,
	async (req, res) => {
		const id = parseWith(sprintIdParam, req.params.id);
		if (!id.ok) return sendValidationError(res, id.body);
		const burndown = await sprintBurndown(req.workspace!.workspaceId, id.data);
		if (!burndown) return sendRefusal(res, { kind: "not_found" });
		res.json(burndown);
	},
);

/** The figures of a running sprint (#411). Any member reads them. */
trackerSprintsRouter.get(
	`${sprintPath}/progress`,
	requireWorkspaceMember,
	async (req, res) => {
		const id = parseWith(sprintIdParam, req.params.id);
		if (!id.ok) return sendValidationError(res, id.body);
		const report = await sprintReport(req.workspace!.workspaceId, id.data);
		if (!report) return sendRefusal(res, { kind: "not_found" });
		res.json(report);
	},
);
