import { type RequestHandler, Router } from "express";
import { z } from "zod";
import { db } from "../../db/kysely.js";
import { checkActorCanManage, lookupMembership } from "../../lib/helpers.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { getAssignmentMarks } from "./assignment-preview.js";
import { addDays } from "./capacity.js";
import { getCapacityReport } from "./capacity-report.js";
import {
	addAvailability,
	deleteAvailability,
	setWeeklyMinutes,
} from "./capacity-store.js";
import {
	calendarDate,
	cardIdParam,
	exceptionParams,
	memberParams,
	sprintIdParam,
	validateParams,
	workloadParams,
} from "./validate-params.js";

const hoursBody = z.object({
	// Required: an empty body must not clear the hours.
	weeklyMinutes: z.number().int().min(0).max(10080).nullable(),
});

/** Longest exception, both ends included. */
const MAX_DAYS = 366;

const exceptionBody = z
	.object({
		startDate: calendarDate,
		endDate: calendarDate,
		dailyMinutes: z.number().int().min(0).max(1440),
	})
	.refine((body) => body.endDate >= body.startDate, {
		message: "The end date is before the start date",
		path: ["endDate"],
	})
	.refine((body) => body.endDate < addDays(body.startDate, MAX_DAYS), {
		message: `Use a range of at most ${MAX_DAYS} days`,
		path: ["endDate"],
	});

const weekQuery = z.object({
	week: z.enum(["this", "next"], "week must be this or next").default("this"),
});

/** A card's own dates, or the dates of one not created yet. */
const previewQuery = z
	.object({
		cardId: cardIdParam.optional(),
		startDate: calendarDate.optional(),
		dueDate: calendarDate.optional(),
		sprintId: sprintIdParam.optional(),
	})
	.refine((q) => !q.cardId || (!q.startDate && !q.dueDate && !q.sprintId), {
		message: "Send cardId, or dates and a sprint",
		path: ["cardId"],
	});

/** Availability is the member's own: nobody else writes it. */
const ownOnly: RequestHandler = async (req, res, next) => {
	const userId = Number(req.params.userId);
	if (userId !== req.user!.id) {
		return res
			.status(403)
			.json({ error: "You can only change your own availability" });
	}
	next();
};

export const capacityRouter = Router({ mergeParams: true });

capacityRouter.get(
	"/workload/capacity",
	validateParams(workloadParams),
	requireWorkspaceMember,
	async (req, res) => {
		const query = parseWith(weekQuery, req.query, { fieldErrors: true });
		if (!query.ok) return sendValidationError(res, query.body);
		res.json(
			await getCapacityReport(db, req.workspace!.workspaceId, {
				next: query.data.week === "next",
			}),
		);
	},
);

capacityRouter.put(
	"/workload/members/:userId/capacity",
	validateParams(memberParams),
	requireWorkspaceMember,
	async (req, res) => {
		const { workspaceId, role } = req.workspace!;
		// Only the predicate: the helper's own status is 404.
		if (!checkActorCanManage(role).allowed) {
			return res
				.status(403)
				.json({ error: "Only owners and admins set weekly hours" });
		}
		const userId = Number(req.params.userId);
		if (!(await lookupMembership(userId, workspaceId))) {
			return res.status(404).json({ error: "Not found" });
		}
		const body = parseWith(hoursBody, req.body, { fieldErrors: true });
		if (!body.ok) return sendValidationError(res, body.body);
		const { weeklyMinutes } = body.data;
		try {
			await setWeeklyMinutes(db, workspaceId, userId, weeklyMinutes);
		} catch (err) {
			// The member left between the check and the write.
			if ((err as { code?: string }).code !== "23503") throw err;
			return res.status(404).json({ error: "Not found" });
		}
		res.json({ userId, weeklyMinutes });
	},
);

capacityRouter.post(
	"/workload/members/:userId/availability",
	validateParams(memberParams),
	requireWorkspaceMember,
	ownOnly,
	async (req, res) => {
		const body = parseWith(exceptionBody, req.body, { fieldErrors: true });
		if (!body.ok) return sendValidationError(res, body.body);
		const { workspaceId } = req.workspace!;
		try {
			const id = await addAvailability(
				db,
				workspaceId,
				req.user!.id,
				body.data,
			);
			res.status(201).json({ id, ...body.data });
		} catch (err) {
			// The member left between the check and the write.
			if ((err as { code?: string }).code !== "23503") throw err;
			res.status(404).json({ error: "Not found" });
		}
	},
);

capacityRouter.delete(
	"/workload/members/:userId/availability/:exceptionId",
	validateParams(exceptionParams),
	requireWorkspaceMember,
	ownOnly,
	async (req, res) => {
		const deleted = await deleteAvailability(
			db,
			req.workspace!.workspaceId,
			req.user!.id,
			Number(req.params.exceptionId),
		);
		if (!deleted) return res.status(404).json({ error: "Not found" });
		res.status(204).end();
	},
);

/** Who would be unavailable or over capacity if given this item. */
capacityRouter.get(
	"/workload/assignment-preview",
	validateParams(workloadParams),
	requireWorkspaceMember,
	async (req, res) => {
		const query = parseWith(previewQuery, req.query, { fieldErrors: true });
		if (!query.ok) return sendValidationError(res, query.body);
		const members = await getAssignmentMarks(
			db,
			req.workspace!.workspaceId,
			query.data,
		);
		if (!members) return res.status(404).json({ error: "Not found" });
		res.json({ members });
	},
);
