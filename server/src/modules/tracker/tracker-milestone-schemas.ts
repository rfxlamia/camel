import { z } from "zod";
import { validateDueDate } from "../../validators/input-length.js";
import { positiveIdParam } from "../../validators/schemas.js";

export const MILESTONE_NAME_MAX = 200;

export const milestoneIdParam = positiveIdParam("invalid milestone id");

export function calendarDate(field: string) {
	return z
		.string({ error: `${field} must be YYYY-MM-DD` })
		.trim()
		.refine((value) => validateDueDate(value).valid, {
			error: `${field} must be YYYY-MM-DD`,
		});
}

/** POST body for a project milestone: a name and an inclusive date span. */
export const milestoneBody = z
	.object(
		{
			name: z
				.string({ error: "name is required" })
				.trim()
				.min(1, { error: "name is required" })
				.max(MILESTONE_NAME_MAX, {
					error: `name must be at most ${MILESTONE_NAME_MAX} characters`,
				}),
			startDate: calendarDate("startDate"),
			endDate: calendarDate("endDate"),
		},
		{ error: "name, startDate and endDate are required" },
	)
	.refine((value) => value.endDate >= value.startDate, {
		error: "end date must be on or after the start date",
		path: ["endDate"],
	});
