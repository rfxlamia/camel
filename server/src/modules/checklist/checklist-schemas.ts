import { z } from "zod";
import { positiveIdParam } from "../../validators/schemas.js";

export const checklistCardIdParam = positiveIdParam("invalid card id");
export const checklistItemIdParam = positiveIdParam(
	"invalid checklist item id",
);

const title = z
	.string({ message: "title is required" })
	.trim()
	.min(1, "title is required")
	.max(500, "title must be at most 500 characters");

export const createChecklistItemBody = z.object({ title });

export const patchChecklistItemBody = z
	.object({
		done: z.boolean({ message: "done must be a boolean" }).optional(),
		title: title.optional(),
	})
	.strict()
	.refine((v) => v.done !== undefined || v.title !== undefined, {
		message: "nothing to update",
	});
