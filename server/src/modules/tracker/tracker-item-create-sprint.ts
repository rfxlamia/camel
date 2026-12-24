// #409: the sprint a new Task starts in.
import { sql } from "kysely";
import { positionBetween } from "../../core/position.js";
import type { DBTransaction } from "../../db/kysely.js";
import { parseWith } from "../../validators/http.js";
import type {
	ConflictResult,
	InvalidResult,
} from "./tracker-item-create-write.js";
import { sprintIdField } from "./tracker-sprint-schemas.js";
import { SPRINT_REFUSALS } from "./tracker-sprints.js";
import { TASK_SPRINT_REFUSALS } from "./tracker-task-sprint-write.js";

export type CreateSprint = { id: number; name: string; position: number };

const invalid = (sprintId: string): InvalidResult => ({
	kind: "invalid",
	fieldErrors: { sprintId },
});
const conflict = (code: "sprints_off" | "sprint_ended"): ConflictResult => ({
	kind: "conflict",
	error: SPRINT_REFUSALS[code],
	code,
});

/**
 * The sprint a create body names, with the place after its last Task, or
 * `null` without one. Creation holds the workspace row exclusively, so no
 * sprint or project change runs beside it.
 */
export async function resolveCreateSprint(
	trx: DBTransaction,
	value: unknown,
	projectId: number | null,
): Promise<CreateSprint | null | InvalidResult | ConflictResult> {
	if (value === undefined) return null;
	const parsed = parseWith(sprintIdField, value);
	if (!parsed.ok) return invalid(parsed.body.error);
	if (parsed.data === null) return null;
	if (projectId === null) return invalid(TASK_SPRINT_REFUSALS.no_project);
	const project = await trx
		.selectFrom("tracker_projects")
		.select("sprints_enabled")
		.where("id", "=", projectId)
		.executeTakeFirstOrThrow();
	if (!project.sprints_enabled) return conflict("sprints_off");
	const sprint = await trx
		.selectFrom("tracker_sprints")
		.select(["id", "name", "ended_at"])
		.where("id", "=", parsed.data)
		.where("project_id", "=", projectId)
		.where("deleted_at", "is", null)
		.forNoKeyUpdate()
		.executeTakeFirst();
	if (!sprint) return invalid(TASK_SPRINT_REFUSALS.other_project);
	if (sprint.ended_at) return conflict("sprint_ended");
	const last = await trx
		.selectFrom("cards")
		.select(sql<number | null>`max(sprint_position)`.as("position"))
		.where("sprint_id", "=", sprint.id)
		.executeTakeFirst();
	return {
		id: sprint.id,
		name: sprint.name,
		position: positionBetween(last?.position ?? null, null),
	};
}
