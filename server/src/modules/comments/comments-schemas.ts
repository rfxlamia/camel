import { z } from "zod";
import { positiveIdParam } from "../../validators/schemas.js";

export const commentCardIdParam = positiveIdParam("invalid card id");

export const createCommentBody = z.object({
	body: z
		.string({ message: "body is required" })
		.trim()
		.min(1, "body is required")
		.max(5000, "body must be at most 5000 characters"),
});
