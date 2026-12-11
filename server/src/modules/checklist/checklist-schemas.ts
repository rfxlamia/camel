import { z } from "zod";
import {
	CHECKLIST_ITEM_TITLE_MAX,
	checklistItemTitle,
} from "../../lib/checklist-items.js";
import { positiveIdParam } from "../../validators/schemas.js";

export const checklistCardIdParam = positiveIdParam("invalid card id");
export const checklistItemIdParam = positiveIdParam(
	"invalid checklist item id",
);

const title = checklistItemTitle({
	type: "title is required",
	blank: "title is required",
	tooLong: `title must be at most ${CHECKLIST_ITEM_TITLE_MAX} characters`,
});

/** The card version the client last saw; a stale one gets a 409. */
const cardVersion = z
	.number({ message: "version is required" })
	.int({ message: "version must be a positive integer" })
	.positive({ message: "version must be a positive integer" });

export const createChecklistItemBody = z.object({
	title,
	version: cardVersion,
});

export const deleteChecklistItemBody = z.object({ version: cardVersion });

export const patchChecklistItemBody = z
	.object({
		done: z.boolean({ message: "done must be a boolean" }).optional(),
		title: title.optional(),
		version: cardVersion,
	})
	.strict()
	.refine((v) => v.done !== undefined || v.title !== undefined, {
		message: "nothing to update",
	});
