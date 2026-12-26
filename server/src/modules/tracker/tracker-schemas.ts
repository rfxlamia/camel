import { z } from "zod";
import { parseKeyFromUrl } from "../../core/tracker-key.js";
import { parseWith } from "../../validators/http.js";
import {
	type ValidationResult,
	validateCardDescription,
	validateCardTitle,
} from "../../validators/input-length.js";
import {
	intField,
	positiveIdParam,
	requiredVersion,
	trimmedRequired,
} from "../../validators/schemas.js";
import { routeKeyParam } from "./tracker-item-route-helpers.js";

const TRACKER_KEY_MESSAGE = "invalid tracker key";

/** `:key` route param (e.g. `CT-42`) parsed into `{ prefix, keyNumber }`. */
const trackerKeyParam = z.string().transform((raw, ctx) => {
	const parsed = parseKeyFromUrl(raw);
	if (!parsed) {
		ctx.issues.push({
			code: "custom",
			message: TRACKER_KEY_MESSAGE,
			input: raw,
		});
		return z.NEVER;
	}
	return parsed;
});

export function parseTrackerKey(raw: string | string[]) {
	return parseWith(trackerKeyParam, routeKeyParam(raw));
}

export const VOCAB_KINDS = ["status", "priority", "label"] as const;

export const vocabularyKind = z.enum(VOCAB_KINDS, {
	error: "kind must be status, priority, or label",
});

/** Reorder neighbours: each key, when present, must be a string; one is required. */
export const reorderNeighborKeys = z
	.object(
		{
			beforeKey: z.string({ error: "beforeKey must be a string" }).optional(),
			afterKey: z.string({ error: "afterKey must be a string" }).optional(),
		},
		// A JSON array body used to destructure to two undefineds, so keep that message.
		{ error: "beforeKey or afterKey is required" },
	)
	.refine(
		(value) => value.beforeKey !== undefined || value.afterKey !== undefined,
		{
			error: "beforeKey or afterKey is required",
		},
	);

/** The largest id PostgreSQL can hold in an INTEGER column. */
export const MAX_ID = 2_147_483_647;

/** An id route param that is refused instead of overflowing the column. */
export const trackerIdParam = (message: string) =>
	positiveIdParam(message).refine((id) => id <= MAX_ID, { error: message });

/** `GET /work-items?projectId=` lists the tasks of one project only. */
export const listProjectQuery = z.object({
	projectId: trackerIdParam("projectId must be a valid project id").optional(),
});

export const projectIdParam = positiveIdParam("invalid project id");
export const phaseIdParam = positiveIdParam("invalid phase id");
export const nameField = trimmedRequired("name is required");

const PROJECT_ICON_MESSAGE = "icon must be a Lucide icon name";

/**
 * Optional kebab-case Lucide icon name (e.g. `calendar-days`). Only the shape
 * is checked; the client falls back when a name is not a known icon.
 * `undefined` leaves the icon unchanged and `null` clears it.
 */
export const projectIconField = z
	.string({ error: PROJECT_ICON_MESSAGE })
	.max(64, { error: PROJECT_ICON_MESSAGE })
	.regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, { error: PROJECT_ICON_MESSAGE })
	.nullable()
	.optional();
export { requiredVersion };
export const titleField = trimmedRequired("title is required");
/** A card's own rules and messages, for the strict Epic and Subtask bodies. */
const cardText = (check: (value: string) => ValidationResult) =>
	z.unknown().transform((raw, ctx) => {
		const result = check(raw as string);
		if (result.valid) return result.trimmed ?? "";
		ctx.issues.push({ code: "custom", message: result.error, input: raw });
		return z.NEVER;
	});
export const cardTitleField = cardText(validateCardTitle);
export const cardDescriptionField = cardText(validateCardDescription);
export const statusIdField = intField("statusId must be an integer");

const COLUMN_LOCKED_MESSAGE = "column_id cannot be set on a Tracker item";

/**
 * Tracker items are column-less `cards` rows; a PATCH may never give them a
 * column (no promote flow). Any `column_id` key, even null, is rejected.
 */
export const trackerPatchColumnGuard = z.looseObject({
	column_id: z.never({ error: COLUMN_LOCKED_MESSAGE }).optional(),
});
