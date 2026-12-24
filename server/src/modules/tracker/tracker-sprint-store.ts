// #409: creates, edits and deletes the sprints of a project.
import { sql } from "kysely";
import { type DBTransaction, db } from "../../db/kysely.js";
import { recordActivity } from "../../lib/helpers.js";
import { retryWhileBusy } from "../../lib/retry-while-busy.js";
import { shareWorkspaceLock } from "../../lib/workspace-mutation-lock.js";
import {
	lockSprint,
	lockSprintProject,
	type Sprint,
	type SprintActor,
	type SprintRefusal,
	selectSprints,
	serializeSprint,
} from "./tracker-sprint-rows.js";
import type { SprintFields } from "./tracker-sprint-schemas.js";

type SprintDates = { startDate: string | null; endDate: string | null };

/** Why the sprint may not get these dates; `stored` is set while it runs. */
function dateError(
	{ startDate, endDate }: SprintDates,
	stored?: SprintDates,
): SprintRefusal | null {
	if (stored && startDate !== stored.startDate) {
		return {
			kind: "invalid",
			field: "startDate",
			error: "The start date of a running sprint cannot change.",
		};
	}
	if (stored && endDate === null) {
		return {
			kind: "invalid",
			field: "endDate",
			error: "A running sprint needs an end date.",
		};
	}
	if (startDate !== null && endDate !== null && endDate < startDate) {
		return {
			kind: "invalid",
			field: "endDate",
			error: "end date must be on or after the start date",
		};
	}
	return null;
}

export const recordSprint = (
	trx: DBTransaction,
	actor: SprintActor,
	eventType:
		| "tracker_sprint_created"
		| "tracker_sprint_updated"
		| "tracker_sprint_started"
		| "tracker_sprint_ended"
		| "tracker_sprint_deleted",
	sprint: Sprint,
	extra: {
		changed?: string[];
		released?: number;
		completed?: number;
		canceled?: number;
		moved?: number;
	} = {},
) =>
	recordActivity(trx, actor.user, actor.workspaceId, eventType, {
		payload: {
			sprintId: sprint.id,
			projectId: sprint.projectId,
			name: sprint.name,
			...extra,
		},
	});

export const readSprint = async (trx: DBTransaction, id: number) =>
	serializeSprint(
		await selectSprints(trx).where("s.id", "=", id).executeTakeFirstOrThrow(),
	);

/** Adds a planned sprint. The caller holds the project row. */
export async function insertSprint(
	trx: DBTransaction,
	actor: SprintActor,
	projectId: number,
	{ name, goal = "", startDate = null, endDate = null }: SprintFields,
): Promise<Sprint> {
	// Deleted sprints count too: a number is never used twice.
	const { last } = await trx
		.selectFrom("tracker_sprints")
		.select((eb) => eb.fn.max("number").as("last"))
		.where("project_id", "=", projectId)
		.executeTakeFirstOrThrow();
	const number = (last ?? 0) + 1;
	const { id } = await trx
		.insertInto("tracker_sprints")
		.values({
			project_id: projectId,
			number,
			name: name || `Sprint ${number}`,
			goal,
			start_date: startDate,
			end_date: endDate,
			created_by: actor.user.id,
		})
		.returning("id")
		.executeTakeFirstOrThrow();
	const sprint = await readSprint(trx, id);
	await recordSprint(trx, actor, "tracker_sprint_created", sprint);
	return sprint;
}

export async function createSprint(
	actor: SprintActor,
	projectId: number,
	fields: SprintFields,
): Promise<SprintRefusal | { kind: "ok"; sprint: Sprint }> {
	const { startDate = null, endDate = null } = fields;
	return db.transaction().execute(async (trx) => {
		await shareWorkspaceLock(trx, actor.workspaceId);
		const refusal =
			(await lockSprintProject(trx, actor, projectId)) ??
			dateError({ startDate, endDate });
		if (refusal) return refusal;
		return {
			kind: "ok",
			sprint: await insertSprint(trx, actor, projectId, fields),
		};
	});
}

const EDITABLE = ["name", "goal", "startDate", "endDate"] as const;

export async function updateSprint(
	actor: SprintActor,
	sprintId: number,
	{ version, ...change }: SprintFields & { version: number },
): Promise<SprintRefusal | { kind: "ok"; sprint: Sprint; changed: boolean }> {
	return db.transaction().execute(async (trx) => {
		const locked = await lockSprint(trx, actor, sprintId);
		if ("refusal" in locked) return locked.refusal;
		const before = serializeSprint(locked.row);
		if (before.state === "ended") {
			return { kind: "refused", code: "sprint_ended" };
		}
		if (before.version !== version) {
			return { kind: "refused", code: "version_conflict" };
		}
		const next = {
			name: change.name ?? before.name,
			goal: change.goal ?? before.goal,
			startDate:
				change.startDate === undefined ? before.startDate : change.startDate,
			endDate: change.endDate === undefined ? before.endDate : change.endDate,
		};
		const refusal = dateError(
			next,
			before.state === "running" ? before : undefined,
		);
		if (refusal) return refusal;
		const changed = EDITABLE.filter((field) => next[field] !== before[field]);
		if (changed.length === 0) {
			return { kind: "ok", sprint: before, changed: false };
		}
		await trx
			.updateTable("tracker_sprints")
			.set({
				name: next.name,
				goal: next.goal,
				start_date: next.startDate,
				end_date: next.endDate,
				version: sql`version + 1`,
				updated_at: sql`now()`,
			})
			.where("id", "=", sprintId)
			.execute();
		const sprint = await readSprint(trx, sprintId);
		await recordSprint(trx, actor, "tracker_sprint_updated", sprint, {
			changed,
		});
		return { kind: "ok", sprint, changed: true };
	});
}

/** Holds the sprint's Tasks until commit; fails when another writer has one. */
export async function lockSprintTasks(
	trx: DBTransaction,
	sprintId: number,
): Promise<void> {
	await trx
		.selectFrom("cards")
		.select("id")
		.where("sprint_id", "=", sprintId)
		.orderBy("id")
		// Another writer may hold one of them and want the next.
		.forNoKeyUpdate()
		.noWait()
		.execute();
}

/**
 * Moves the sprint's Tasks, or only its completed and canceled ones, to "No
 * sprint"; nothing else of them changes.
 */
export async function releaseTasks(
	trx: DBTransaction,
	sprintId: number,
	{ closedOnly = false } = {},
): Promise<number> {
	await lockSprintTasks(trx, sprintId);
	// Reads the statuses again: one may have changed just before the lock.
	const released = await trx
		.updateTable("cards")
		.set({ sprint_id: null, sprint_position: null })
		.where("sprint_id", "=", sprintId)
		.$if(closedOnly, (qb) =>
			qb.where("status_id", "in", (eb) =>
				eb
					.selectFrom("tracker_vocabularies")
					.select("id")
					.where("category", "in", ["completed", "canceled"]),
			),
		)
		.returning("id")
		.execute();
	return released.length;
}

export async function deleteSprint(
	actor: SprintActor,
	sprintId: number,
	version: number,
): Promise<SprintRefusal | { kind: "ok" } | { kind: "busy" }> {
	return retryWhileBusy(() =>
		db
			.transaction()
			.execute(async (trx): Promise<SprintRefusal | { kind: "ok" }> => {
				const locked = await lockSprint(trx, actor, sprintId);
				if ("refusal" in locked) return locked.refusal;
				const sprint = serializeSprint(locked.row);
				if (sprint.state !== "planned") {
					return { kind: "refused", code: `sprint_${sprint.state}` };
				}
				if (sprint.version !== version) {
					return { kind: "refused", code: "version_conflict" };
				}
				await trx
					.updateTable("tracker_sprints")
					.set({
						deleted_at: sql`now()`,
						updated_at: sql`now()`,
						version: sql`version + 1`,
					})
					.where("id", "=", sprintId)
					.execute();
				const released = await releaseTasks(trx, sprintId);
				await recordSprint(trx, actor, "tracker_sprint_deleted", sprint, {
					released,
				});
				return { kind: "ok" };
			}),
	);
}
