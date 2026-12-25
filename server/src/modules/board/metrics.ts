import { Router } from "express";
import { z } from "zod";
import {
	computeFlowMetrics,
	computeMetricsHistory,
} from "../../core/metrics.js";
import { readFlowTimeline } from "../../lib/flow-timeline.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { parseWith, sendValidationError } from "../../validators/http.js";

const WINDOW_DAYS_MESSAGE = "windowDays must be an integer between 1 and 365";
// Digits only, so "1e2", "-3", "1.5" and repeated keys are rejected (#289).
const windowDaysSchema = z
	.string()
	.regex(/^\d+$/)
	.transform(Number)
	.pipe(z.number().int().min(1).max(365));

export const metricsRouter = Router({ mergeParams: true });

metricsRouter.get("/metrics", requireWorkspaceMember, async (req, res) => {
	const { workspaceId } = req.workspace!;

	let windowDays: number | undefined;
	// Absent or empty `?windowDays=` keeps the unbounded default.
	if (req.query.windowDays) {
		const parsed = parseWith(windowDaysSchema, req.query.windowDays, {
			message: WINDOW_DAYS_MESSAGE,
		});
		if (!parsed.ok) return sendValidationError(res, parsed.body);
		windowDays = parsed.data;
	}
	const metrics = computeFlowMetrics(await readFlowTimeline(workspaceId), {
		windowDays,
	});
	res.json(metrics);
});

metricsRouter.get(
	"/metrics/history",
	requireWorkspaceMember,
	async (req, res) => {
		const { workspaceId } = req.workspace!;

		const weeks = req.query.weeks ? Number(req.query.weeks) : undefined;
		if (
			weeks !== undefined &&
			(!Number.isInteger(weeks) || weeks < 1 || weeks > 26)
		) {
			return sendValidationError(res, {
				error: "weeks must be an integer between 1 and 26",
			});
		}
		const history = computeMetricsHistory(await readFlowTimeline(workspaceId), {
			weeks,
		});
		res.json({ weeks: history });
	},
);
