import type { RequestHandler } from "express";
import { z } from "zod";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { validateDueDate } from "../../validators/input-length.js";
import { positiveIdParam, workspaceIdParam } from "../../validators/schemas.js";

export const workloadParams = z.object({ workspaceId: workspaceIdParam });
export const memberParams = z.object({
	workspaceId: workspaceIdParam,
	userId: positiveIdParam("userId must be an integer"),
});

export const exceptionParams = memberParams.extend({
	exceptionId: positiveIdParam("exceptionId must be an integer").refine(
		(id) => Number(id) <= 2_147_483_647,
		"exceptionId is out of range",
	),
});

export const calendarDate = z
	.string({ message: "Use a date as YYYY-MM-DD" })
	.refine(
		(value) => {
			const date = validateDueDate(value);
			return date.valid && date.trimmed === value;
		},
		// abort: range checks on the object must not see a bad date.
		{ message: "Use a date as YYYY-MM-DD", abort: true },
	);

/** A card id that fits the database column. */
const rowId = (name: string) =>
	positiveIdParam(`${name} must be an integer`).refine(
		(id) => Number(id) <= 2_147_483_647,
		`${name} is out of range`,
	);
export const cardIdParam = rowId("cardId");
export const sprintIdParam = rowId("sprintId");

/** Validate route params up front so the 400 carries fieldErrors. */
export function validateParams(schema: z.ZodType): RequestHandler {
	return (req, res, next) => {
		const parsed = parseWith(schema, req.params, { fieldErrors: true });
		if (!parsed.ok) return sendValidationError(res, parsed.body);
		next();
	};
}
