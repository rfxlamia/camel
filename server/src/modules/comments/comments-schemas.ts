import { z } from "zod";
import { positiveIdParam } from "../../validators/schemas.js";
import { EXISTING_CARD_ATTACHMENT_LIMIT } from "../board/index.js";

export const commentCardIdParam = positiveIdParam("invalid card id");

export const createCommentBody = z.object({
	body: z
		.string({ message: "body is required" })
		.trim()
		.min(1, "body is required")
		.max(5000, "body must be at most 5000 characters"),
	/** Images already uploaded as attachments of this card, in display order. */
	attachmentIds: z
		.array(
			z.number().int().positive("attachmentIds must be positive integers"),
			{ message: "attachmentIds must be an array of ids" },
		)
		.max(
			EXISTING_CARD_ATTACHMENT_LIMIT,
			`attachmentIds can hold at most ${EXISTING_CARD_ATTACHMENT_LIMIT} ids`,
		)
		.refine((ids) => new Set(ids).size === ids.length, {
			message: "attachmentIds must be unique",
		})
		.default([]),
});
