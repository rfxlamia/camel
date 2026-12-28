// #409: starts a planned sprint.
import { sql } from "kysely";
import { type DBTransaction, db } from "../../db/kysely.js";
import { retryWhileBusy } from "../../lib/retry-while-busy.js";
import { logTasks } from "./tracker-sprint-events.js";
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

export async function startInTransaction(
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
			estimates_used: sql`(SELECT p.time_estimates_enabled
				FROM tracker_projects AS p WHERE p.id = ${planned.projectId})`,
			updated_at: sql`now()`,
			version: sql`version + 1`,
		})
		.where("id", "=", sprintId)
		.execute();
	const scope = await trx
		.selectFrom("cards")
		.select("id")
		.where("sprint_id", "=", sprintId)
		.execute();
	// `releaseTasks` locked them, so each later change finds the sprint running.
	await logTasks(
		trx,
		{ sprintId, actorId: actor.user.id, kind: "in_scope" },
		scope.map((task) => task.id),
	);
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
