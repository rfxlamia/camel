// #409: starts a planned sprint.
import { sql } from "kysely";
import { type DBTransaction, db } from "../../db/kysely.js";
import { retryWhileBusy } from "../../lib/retry-while-busy.js";
import {
	hasRunningSprint,
	lockSprint,
	type Sprint,
	type SprintActor,
	type SprintRefusal,
	serializeSprint,
} from "./tracker-sprint-rows.js";
import {
	readSprint,
	recordSprint,
	releaseTasks,
} from "./tracker-sprint-store.js";

/** Its Tasks, as its original scope. `releaseTasks` locked them. */
async function logScope(trx: DBTransaction, actor: SprintActor, id: number) {
	await trx
		.insertInto("tracker_sprint_events")
		.columns([
			"sprint_id",
			"card_id",
			"key_number",
			"workspace_name",
			"title",
			"kind",
			"actor_id",
		])
		.expression((eb) =>
			eb
				.selectFrom("cards as c")
				.innerJoin("workspaces as w", "w.id", "c.workspace_id")
				.select([
					"c.sprint_id",
					"c.id",
					"c.key_number",
					"w.name",
					"c.title",
					sql.lit("in_scope").as("kind"),
					sql<number>`${actor.user.id}::integer`.as("actor_id"),
				])
				.where("c.sprint_id", "=", id)
				.orderBy("c.sprint_position")
				.orderBy("c.id"),
		)
		.execute();
}

/** A sprint starts with both dates, and not after its last day. */
function startDateError(
	{ startDate, endDate }: Sprint,
	pastEnd: boolean,
): SprintRefusal | null {
	if (startDate === null) {
		const missing =
			endDate === null ? "a start and an end date" : "a start date";
		return {
			kind: "invalid",
			field: "startDate",
			error: `Add ${missing} before starting this sprint.`,
		};
	}
	if (endDate === null) {
		return {
			kind: "invalid",
			field: "endDate",
			error: "Add an end date before starting this sprint.",
		};
	}
	if (pastEnd) {
		return {
			kind: "invalid",
			field: "endDate",
			error: "The end date has passed. Choose today or later.",
		};
	}
	return null;
}

async function startInTransaction(
	trx: DBTransaction,
	actor: SprintActor,
	sprintId: number,
	version: number,
): Promise<SprintRefusal | { kind: "ok"; sprint: Sprint }> {
	// The project lock inside keeps other starts and assignments out.
	const locked = await lockSprint(trx, actor, sprintId);
	if ("refusal" in locked) return locked.refusal;
	const planned = serializeSprint(locked.row);
	if (planned.state !== "planned") {
		const code = planned.state === "ended" ? "sprint_ended" : "already_started";
		return { kind: "refused", code };
	}
	if (planned.version !== version) {
		return { kind: "refused", code: "version_conflict" };
	}
	if (await hasRunningSprint(trx, planned.projectId)) {
		return { kind: "refused", code: "another_running" };
	}
	const refusal = startDateError(planned, locked.row.past_end);
	if (refusal) return refusal;

	const released = await releaseTasks(trx, sprintId, { closedOnly: true });
	await trx
		.updateTable("tracker_sprints")
		.set({
			started_at: sql`now()`,
			updated_at: sql`now()`,
			version: sql`version + 1`,
		})
		.where("id", "=", sprintId)
		.execute();
	await logScope(trx, actor, sprintId);
	const sprint = await readSprint(trx, sprintId);
	await recordSprint(trx, actor, "tracker_sprint_started", sprint, {
		released,
	});
	return { kind: "ok", sprint };
}

export const startSprint = (
	actor: SprintActor,
	sprintId: number,
	version: number,
) =>
	retryWhileBusy(() =>
		db
			.transaction()
			.execute((trx) => startInTransaction(trx, actor, sprintId, version)),
	);
