import { z } from "zod";
import { intField } from "../../validators/schemas.js";
import {
	calendarDate,
	MILESTONE_NAME_MAX,
} from "./tracker-milestone-schemas.js";
import { MAX_ID, requiredVersion, trackerIdParam } from "./tracker-schemas.js";

const NAME_MAX = MILESTONE_NAME_MAX;
const GOAL_MAX = 1000;

export const sprintIdParam = trackerIdParam("invalid sprint id");

const nameText = z
	.string({ error: "name must be a string" })
	.trim()
	.max(NAME_MAX, { error: `name must be at most ${NAME_MAX} characters` });

const fields = {
	goal: z
		.string({ error: "goal must be a string" })
		.trim()
		.max(GOAL_MAX, { error: `goal must be at most ${GOAL_MAX} characters` })
		.optional(),
	startDate: calendarDate("startDate").nullable().optional(),
	endDate: calendarDate("endDate").nullable().optional(),
};

/** A missing or blank name becomes "Sprint <number>". */
export const sprintCreateBody = z.strictObject({
	...fields,
	name: nameText.optional(),
});

export const sprintUpdateBody = z
	.strictObject({
		...fields,
		name: nameText.min(1, { error: "name is required" }).optional(),
		version: requiredVersion,
	})
	.refine(
		({ version: _version, ...change }) =>
			Object.values(change).some((value) => value !== undefined),
		{ error: "name, goal, startDate or endDate is required" },
	);

/** Body of a sprint action that changes no field: delete and start. */
export const sprintVersionBody = z.strictObject(
	{ version: requiredVersion },
	{ error: "version must be an integer" },
);

const SPRINT_ID_MESSAGE = "sprintId must be a sprint id or null";

/** Body field `sprintId`: a sprint, or null for "No sprint". */
export const sprintIdField = intField(SPRINT_ID_MESSAGE)
	.positive({ error: SPRINT_ID_MESSAGE })
	.max(MAX_ID, { error: SPRINT_ID_MESSAGE })
	.nullable();

/** Where a Task goes: a sprint or none, and next to which Tasks. */
export const taskSprintBody = z.strictObject({
	version: requiredVersion,
	sprintId: sprintIdField,
	beforeKey: z.string({ error: "beforeKey must be a string" }).optional(),
	afterKey: z.string({ error: "afterKey must be a string" }).optional(),
});

export type SprintFields = z.output<typeof sprintCreateBody>;
