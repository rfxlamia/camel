// #475: Epics group the Tasks of one project across its phases.
import { type Request, Router } from "express";
import { z } from "zod";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { publishEvent } from "../../realtime.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import {
	type ValidationResult,
	validateCardDescription,
	validateCardTitle,
} from "../../validators/input-length.js";
import { positiveIdParam, requiredVersion } from "../../validators/schemas.js";
import { EPIC_STATES } from "./tracker-epic-state.js";
import { createEpic, listEpics, updateEpic } from "./tracker-epic-store.js";

export const trackerEpicsRouter = Router({ mergeParams: true });

const MAX_ID = 2_147_483_647;

const idParam = (message: string) =>
	positiveIdParam(message).refine((id) => id <= MAX_ID, { error: message });
const projectParam = idParam("invalid project id");
const epicParam = idParam("invalid epic id");

/** The same rules and messages a Task's title and description follow. */
const cardText = (check: (value: string) => ValidationResult) =>
	z.unknown().transform((raw, ctx) => {
		const result = check(raw as string);
		if (result.valid) return result.trimmed ?? "";
		ctx.issues.push({ code: "custom", message: result.error, input: raw });
		return z.NEVER;
	});
const title = cardText(validateCardTitle);
const description = cardText(validateCardDescription);

const createBody = z.strictObject({
	title,
	description: description.optional(),
});
const updateBody = z.strictObject({
	version: requiredVersion,
	state: z
		.enum(EPIC_STATES, {
			error: `state must be one of ${EPIC_STATES.join(", ")}`,
		})
		.optional(),
	title: title.optional(),
	description: description.optional(),
});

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
		const body = parseWith(updateBody, req.body);
		if (!body.ok) return sendValidationError(res, body.body);

		const result = await updateEpic({
			...body.data,
			actor: req.user!,
			workspaceId: req.workspace!.workspaceId,
			epicId: epicId.data,
		});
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
			case "ok":
				if (result.changed) await announce(req);
				return res.json(result.epic);
		}
	},
);
