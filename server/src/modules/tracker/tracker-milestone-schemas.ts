import { z } from "zod";
import { validateDueDate } from "../../validators/input-length.js";
import { positiveIdParam } from "../../validators/schemas.js";

export const MILESTONE_NAME_MAX = 200;

export const milestoneIdParam = positiveIdParam("invalid milestone id");

/** POST body for a project milestone: a name and a calendar date. */
export const milestoneBody = z.object(
	{
		name: z
			.string({ error: "name is required" })
			.trim()
			.min(1, { error: "name is required" })
			.max(MILESTONE_NAME_MAX, {
				error: `name must be at most ${MILESTONE_NAME_MAX} characters`,
			}),
		date: z
			.string({ error: "date must be YYYY-MM-DD" })
			.refine((value) => validateDueDate(value).valid, {
				error: "date must be YYYY-MM-DD",
			}),
	},
	{ error: "name and date are required" },
);
