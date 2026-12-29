// #475: Epics group the Tasks of one project across its phases.
import { type Request, Router } from "express";
import { z } from "zod";
import { reopenManyAncestorsField } from "../../lib/ancestor-reopening.js";
import { moveColumnsField } from "../../lib/column-mapping.js";
import { EPIC_STATES } from "../../lib/epic-state.js";
import { confirmMoveField, projectMoveAnswer } from "../../lib/project-move.js";
import { TASKS_BUSY } from "../../lib/retry-while-busy.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { publishEvent } from "../../realtime.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { intField, requiredVersion } from "../../validators/schemas.js";
import { announceMappedMoves } from "../board/index.js";
import { REASON_MAX } from "./tracker-epic-state.js";
import { createEpic, listEpics, updateEpic } from "./tracker-epic-store.js";
import { calendarDate } from "./tracker-milestone-schemas.js";
import {
	cardDescriptionField,
	cardTitleField,
	trackerIdParam,
} from "./tracker-schemas.js";

export const trackerEpicsRouter = Router({ mergeParams: true });

const projectParam = trackerIdParam("invalid project id");
const epicParam = trackerIdParam("invalid epic id");

const AFTER_MESSAGE = "afterEpicId must be an Epic id or null";
const PROJECT_MESSAGE = "projectId must be a project id";
const createBody = z.strictObject({
	title: cardTitleField,
	description: cardDescriptionField.optional(),
});
const updateBody = z
	.strictObject({
		version: requiredVersion,
		state: z
			.enum(EPIC_STATES, {
				error: `state must be one of ${EPIC_STATES.join(", ")}`,
			})
			.optional(),
		title: cardTitleField.optional(),
		description: cardDescriptionField.optional(),
		// The Epic that comes before; `null` puts it first.
		afterEpicId: intField(AFTER_MESSAGE)
			.positive({ error: AFTER_MESSAGE })
			.max(2_147_483_647, { error: AFTER_MESSAGE })
			.nullable()
			.optional(),
		// With state done: why the Epic is completed with open Tasks, and when.
		reason: z
			.string({ error: "reason must be text" })
			.trim()
			.max(REASON_MAX, {
				error: `reason must be at most ${REASON_MAX} characters`,
			})
			.optional(),
		completedOn: calendarDate("completedOn").optional(),
		startDate: calendarDate("startDate").nullable().optional(),
		targetDate: calendarDate("targetDate").nullable().optional(),
		// Not nullable: an Epic always belongs to a project.
		projectId: intField(PROJECT_MESSAGE)
			.positive({ error: PROJECT_MESSAGE })
			.max(2_147_483_647, { error: PROJECT_MESSAGE })
			.optional(),
		confirmMove: confirmMoveField,
		moveColumns: moveColumnsField,
		reopenAncestors: reopenManyAncestorsField,
	})
	.refine(
		(body) => body.projectId === undefined || body.afterEpicId === undefined,
		{
			error: "afterEpicId cannot be sent with projectId",
			path: ["afterEpicId"],
		},
	);

const epicsPath = "/tracker/projects/:projectId/epics";

const announce = (req: Request) =>
	publishEvent(req.workspace!.workspaceId, {
		type: "tracker.project.updated",
		actor: req.user!,
	});

trackerEpicsRouter.get(epicsPath, requireWorkspaceMember, async (req, res) => {
	const projectId = parseWith(projectParam, req.params.projectId);
	if (!projectId.ok) return sendValidationError(res, projectId.body);
	const epics = await listEpics(req.workspace!.workspaceId, projectId.data);
	if (!epics) return res.status(404).json({ error: "project not found" });
	res.json({ epics });
});

trackerEpicsRouter.post(epicsPath, requireWorkspaceMember, async (req, res) => {
	const projectId = parseWith(projectParam, req.params.projectId);
	if (!projectId.ok) return sendValidationError(res, projectId.body);
	const body = parseWith(createBody, req.body);
	if (!body.ok) return sendValidationError(res, body.body);

	const epic = await createEpic({
		actor: req.user!,
		workspaceId: req.workspace!.workspaceId,
		projectId: projectId.data,
		title: body.data.title,
		description: body.data.description ?? "",
	});
	if (!epic) return res.status(404).json({ error: "project not found" });
	await announce(req);
	res.status(201).json(epic);
});

trackerEpicsRouter.patch(
	"/tracker/epics/:id",
	requireWorkspaceMember,
	async (req, res) => {
		const epicId = parseWith(epicParam, req.params.id);
		if (!epicId.ok) return sendValidationError(res, epicId.body);
		const body = parseWith(updateBody, req.body, { fieldErrors: true });
		if (!body.ok) return sendValidationError(res, body.body);

		const result = await updateEpic({
			...body.data,
			actor: req.user!,
			workspaceId: req.workspace!.workspaceId,
			epicId: epicId.data,
		});
		if (result.kind === "ok" && result.mapped) {
			await announceMappedMoves(
				req.workspace!.workspaceId,
				req.user!,
				result.mapped,
			);
		}
		switch (result.kind) {
			case "not_found":
				return res.status(404).json({ error: "epic not found" });
			case "conflict":
				return res.status(409).json({
					error: "Someone else updated this Epic first.",
					code: "version_conflict",
				});
			case "refused":
				return res.status(409).json(result.refusal);
			case "move":
				return res.status(409).json(projectMoveAnswer(result.move));
			case "bad_columns":
				return sendValidationError(res, { error: result.error });
			case "invalid":
				return sendValidationError(res, {
					error: result.error,
					fieldErrors: result.fieldErrors,
				});
			case "bad_project":
				return sendValidationError(res, { error: "project not found" });
			case "busy":
				return res.status(409).json(TASKS_BUSY);
			case "ok":
				if (result.changed) await announce(req);
				return res.json(result.epic);
		}
	},
);
