import { z } from "zod";
import {
	calendarDate,
	MILESTONE_NAME_MAX,
} from "./tracker-milestone-schemas.js";
import { requiredVersion, trackerIdParam } from "./tracker-schemas.js";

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

export const sprintDeleteBody = z.strictObject(
	{ version: requiredVersion },
	{ error: "version must be an integer" },
);

export type SprintFields = z.output<typeof sprintCreateBody>;
