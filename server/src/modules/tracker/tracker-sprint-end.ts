// #409: ends a running sprint and moves its open Tasks on.
import { sql } from "kysely";
import { POSITION_GAP } from "../../core/position.js";
import { type DBTransaction, db } from "../../db/kysely.js";
import { retryWhileBusy } from "../../lib/retry-while-busy.js";
import { logTasks } from "./tracker-sprint-events.js";
import {
	lockSprint,
	type Sprint,
	type SprintActor,
	type SprintRefusal,
	serializeSprint,
} from "./tracker-sprint-rows.js";
import type {
	SprintDestination,
	SprintEnding,
} from "./tracker-sprint-schemas.js";
import {
	insertSprint,
	lockSprintTasks,
	readSprint,
	recordSprint,
} from "./tracker-sprint-store.js";

export type EndedSprint = {
	sprint: Sprint;
	/** The sprint made for the Tasks that moved on to a new one. */
	created: Sprint | null;
	completed: number;
	canceled: number;
	moved: number;
};
type Target = { id: number | null; name: string | null };
type Task = { id: number; category: string | null };

/** Its Tasks in their order. Their rows are locked, so their status stays. */
async function lockTasks(trx: DBTransaction, sprintId: number) {
	await lockSprintTasks(trx, sprintId);
	return trx
		.selectFrom("cards as c")
		.leftJoin("tracker_vocabularies as st", "st.id", "c.status_id")
		.select(["c.id", "st.category"])
		.where("c.sprint_id", "=", sprintId)
		.orderBy("c.sprint_position")
		.orderBy("c.id")
		.execute();
}

/** Names of these planned sprints, or null when one cannot take Tasks. */
async function plannedNames(
	trx: DBTransaction,
	projectId: number,
	destinations: Iterable<SprintDestination>,
): Promise<Map<number, string> | null> {
	const ids = [...new Set(destinations)].filter(
		(to): to is number => typeof to === "number",
	);
	if (ids.length === 0) return new Map();
	// The project row is locked, so they stay planned until commit.
	const rows = await trx
		.selectFrom("tracker_sprints")
		.select(["id", "name"])
		.where("id", "in", ids)
		.where("project_id", "=", projectId)
		.where("started_at", "is", null)
		.where("deleted_at", "is", null)
		.execute();
	return rows.length === ids.length
		? new Map(rows.map((row) => [row.id, row.name]))
		: null;
}

/** Puts the Tasks behind the last one of the sprint, or into no sprint. */
async function moveOn(trx: DBTransaction, to: number | null, ids: number[]) {
	if (ids.length === 0) return;
	if (to === null) {
		await trx
			.updateTable("cards")
			.set({ sprint_id: null, sprint_position: null })
			.where("id", "in", ids)
			.execute();
		return;
	}
	await sql`UPDATE cards SET sprint_id = ${to}, sprint_position = place.position
		FROM (SELECT ord.id, ord.n * ${POSITION_GAP}::float8 + COALESCE((
				SELECT max(sprint_position) FROM cards WHERE sprint_id = ${to}
			), 0) AS position
			FROM unnest(${ids}::int[]) WITH ORDINALITY AS ord(id, n)) AS place
		WHERE cards.id = place.id`.execute(trx);
}

export async function endInTransaction(
	trx: DBTransaction,
	actor: SprintActor,
	sprintId: number,
	{ version, moveTo, tasks: choices }: SprintEnding,
): Promise<SprintRefusal | ({ kind: "ok" } & EndedSprint)> {
	// The project lock inside keeps assignments and other sprint changes out.
	const locked = await lockSprint(trx, actor, sprintId);
	if ("refusal" in locked) return locked.refusal;
	const running = serializeSprint(locked.row);
	if (running.state !== "running") {
		const code = running.state === "ended" ? "sprint_ended" : "not_running";
		return { kind: "refused", code };
	}
	if (running.version !== version) {
		return { kind: "refused", code: "version_conflict" };
	}

	const tasks = await lockTasks(trx, sprintId);
	const idsOf = (list: Task[]) => list.map((task) => task.id);
	const completed = tasks.filter((task) => task.category === "completed");
	const canceled = tasks.filter((task) => task.category === "canceled");
	const own = new Map(choices.map((choice) => [choice.id, choice.moveTo]));
	const groups = new Map<SprintDestination, number[]>();
	for (const { id, category } of tasks) {
		if (category === "completed" || category === "canceled") continue;
		const to = own.get(id);
		const destination = to === undefined ? moveTo : to;
		groups.set(destination, [...(groups.get(destination) ?? []), id]);
	}
	// Before the first write, because a returned refusal commits.
	const { projectId } = running;
	const names = await plannedNames(trx, projectId, [moveTo, ...groups.keys()]);
	if (!names) return { kind: "refused", code: "bad_destination" };

	const created = groups.has("new")
		? await insertSprint(trx, actor, projectId, {})
		: null;
	const targetOf = (to: SprintDestination): Target => {
		if (to === "new") return { id: created!.id, name: created!.name };
		return { id: to, name: to === null ? null : names.get(to)! };
	};
	// First, so that the log takes the moves below for no change of the sprint.
	await trx
		.updateTable("tracker_sprints")
		.set({
			ended_at: sql`clock_timestamp()`,
			// Its days stay as they were, whatever the setting becomes (#413).
			time_zone: sql`COALESCE((SELECT ws.timezone FROM workspace_settings AS ws
				WHERE ws.workspace_id = ${actor.workspaceId}), 'UTC')`,
			updated_at: sql`now()`,
			version: sql`version + 1`,
		})
		.where("id", "=", sprintId)
		.execute();
	const event = { sprintId, actorId: actor.user.id };
	const closed = idsOf([...completed, ...canceled]);
	await logTasks(trx, { ...event, kind: "closed" }, closed);
	await moveOn(trx, null, closed);
	let moved = 0;
	for (const [destination, ids] of groups) {
		const target = targetOf(destination);
		await logTasks(
			trx,
			{ ...event, kind: "moved_on", destinationName: target.name },
			ids,
		);
		await moveOn(trx, target.id, ids);
		moved += ids.length;
	}

	const sprint = await readSprint(trx, sprintId);
	const counts = {
		completed: completed.length,
		canceled: canceled.length,
		moved,
	};
	await recordSprint(trx, actor, "tracker_sprint_ended", sprint, counts);
	return { kind: "ok", sprint, created, ...counts };
}

export const endSprint = (
	actor: SprintActor,
	sprintId: number,
	ending: SprintEnding,
) =>
	retryWhileBusy(() =>
		db
			.transaction()
			.execute((trx) => endInTransaction(trx, actor, sprintId, ending)),
	);
