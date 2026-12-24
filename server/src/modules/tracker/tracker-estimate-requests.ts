// #410: requests for estimates. `/work-items/:key/estimate` reaches these too.
import { type Request, type Response, Router } from "express";
import { z } from "zod";
import { domainBus, EVENTS } from "../../events.js";
import { TASKS_BUSY } from "../../lib/retry-while-busy.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { publishEvent } from "../../realtime.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { listOwnRequests, saveDraft } from "./tracker-estimate-own-requests.js";
import {
	actorOf,
	MAX_MINUTES,
	sendRefusal,
} from "./tracker-estimate-replies.js";
import {
	type AskScope,
	askPeople,
	listPeople,
} from "./tracker-estimate-request-store.js";
import { calendarDate } from "./tracker-milestone-schemas.js";
import { MAX_ID, parseTrackerKey, trackerIdParam } from "./tracker-schemas.js";
import { sprintIdParam } from "./tracker-sprint-schemas.js";

export const trackerEstimateRequestsRouter = Router({ mergeParams: true });

const itemPath = "/tracker/items/:key/estimate";
const projectParam = trackerIdParam("invalid project id");
const USER_IDS = "userIds must be a list of user ids";
const askBody = z.strictObject({
	userIds: z
		.array(
			z
				.number({ error: USER_IDS })
				.int({ error: USER_IDS })
				.min(1, { error: USER_IDS })
				.max(MAX_ID, { error: USER_IDS }),
			{ error: USER_IDS },
		)
		.min(1, { error: "Choose at least one person." })
		.max(1000, { error: "Choose at most 1000 people." })
		.transform((ids) => [...new Set(ids)]),
	dueDate: calendarDate("dueDate").nullable().default(null),
});
const DRAFT = `minutes must be null or whole minutes from 0 to ${MAX_MINUTES}`;
const draftBody = z.strictObject({
	minutes: z
		.number({ error: DRAFT })
		.int({ error: DRAFT })
		.min(0, { error: DRAFT })
		.max(MAX_MINUTES, { error: DRAFT })
		.nullable(),
});

const ASK = "ask for estimates";

async function sendPeople(req: Request, res: Response, scope: AskScope) {
	const result = await listPeople(actorOf(req), scope);
	if (result.kind !== "ok") return sendRefusal(res, result, ASK);
	return res.json({ people: result.people });
}

async function sendAsked(req: Request, res: Response, scope: AskScope) {
	const body = parseWith(askBody, req.body, { fieldErrors: true });
	if (!body.ok) return sendValidationError(res, body.body);
	const actor = actorOf(req);
	const result = await askPeople(actor, scope, body.data);
	if (result.kind === "busy") return res.status(409).json(TASKS_BUSY);
	if (result.kind !== "ok") return sendRefusal(res, result, ASK);
	const { workspaceId, user } = actor;
	for (const ask of result.asks) {
		domainBus.emit(EVENTS.ESTIMATES_ASKED, {
			type: EVENTS.ESTIMATES_ASKED,
			workspaceId,
			actorId: user.id,
			payload: { ...ask, actorDisplayName: user.displayName },
		});
	}
	// Whoever was asked sees it on an open page.
	await publishEvent(workspaceId, {
		type: "tracker.project.updated",
		actor: user,
	});
	return res.json({ people: result.people });
}

trackerEstimateRequestsRouter
	.route(`${itemPath}/requests`)
	.all(requireWorkspaceMember)
	.get(async (req, res) => {
		const key = parseTrackerKey(req.params.key);
		if (!key.ok) return sendValidationError(res, key.body);
		return sendPeople(req, res, { keyNumber: key.data.keyNumber });
	})
	.post(async (req, res) => {
		const key = parseTrackerKey(req.params.key);
		if (!key.ok) return sendValidationError(res, key.body);
		return sendAsked(req, res, { keyNumber: key.data.keyNumber });
	});

trackerEstimateRequestsRouter
	.route("/tracker/sprints/:id/estimate-requests")
	.all(requireWorkspaceMember)
	.get(async (req, res) => {
		const id = parseWith(sprintIdParam, req.params.id);
		if (!id.ok) return sendValidationError(res, id.body);
		return sendPeople(req, res, { sprintId: id.data });
	})
	.post(async (req, res) => {
		const id = parseWith(sprintIdParam, req.params.id);
		if (!id.ok) return sendValidationError(res, id.body);
		return sendAsked(req, res, { sprintId: id.data });
	});

trackerEstimateRequestsRouter.put(
	`${itemPath}/draft`,
	requireWorkspaceMember,
	async (req, res) => {
		const key = parseTrackerKey(req.params.key);
		if (!key.ok) return sendValidationError(res, key.body);
		const body = parseWith(draftBody, req.body);
		if (!body.ok) return sendValidationError(res, body.body);
		const { keyNumber } = key.data;
		const { minutes } = body.data;
		const result = await saveDraft(actorOf(req), keyNumber, minutes);
		if (result.kind !== "ok") return sendRefusal(res, result);
		res.json({ request: result.request });
	},
);

trackerEstimateRequestsRouter.get(
	"/tracker/projects/:projectId/estimate-requests",
	requireWorkspaceMember,
	async (req, res) => {
		const projectId = parseWith(projectParam, req.params.projectId);
		if (!projectId.ok) return sendValidationError(res, projectId.body);
		const result = await listOwnRequests(actorOf(req), projectId.data);
		if (result.kind !== "ok") return sendRefusal(res, result);
		res.json({ requests: result.requests });
	},
);
