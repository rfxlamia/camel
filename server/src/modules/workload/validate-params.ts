import type { RequestHandler } from "express";
import { z } from "zod";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { positiveIdParam, workspaceIdParam } from "../../validators/schemas.js";

export const workloadParams = z.object({ workspaceId: workspaceIdParam });
export const memberParams = z.object({
	workspaceId: workspaceIdParam,
	userId: positiveIdParam("userId must be an integer"),
});

/** Validate route params up front so the 400 carries fieldErrors. */
export function validateParams(schema: z.ZodType): RequestHandler {
	return (req, res, next) => {
		const parsed = parseWith(schema, req.params, { fieldErrors: true });
		if (!parsed.ok) return sendValidationError(res, parsed.body);
		next();
	};
}
