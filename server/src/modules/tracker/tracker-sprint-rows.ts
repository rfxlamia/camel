// #409: a project's sprint rows, how they are read and how a change locks them.
import { sql } from "kysely";
import type { AuthUser } from "../../auth.js";
import { type DBExecutor, type DBTransaction, db } from "../../db/kysely.js";
import { shareWorkspaceLock } from "../../lib/workspace-mutation-lock.js";
import { liveProject } from "./tracker-milestones.js";
import { formatTimestamp } from "./tracker-phase-serialize.js";
import { checkProjectManager } from "./tracker-project-managers.js";

export type SprintState = "planned" | "running" | "ended";

export type Sprint = {
	id: number;
	projectId: number;
	number: number;
	name: string;
	goal: string;
	startDate: string | null;
	endDate: string | null;
	startedAt: string | null;
	endedAt: string | null;
	/** The zone an ended sprint's days are in, as its burndown reads them. */
	timeZone: string | null;
	state: SprintState;
	/** Running past its end date, by the workspace's calendar. */
	overdue: boolean;
	version: number;
};

export type SprintRefusal =
	| { kind: "not_found" | "forbidden" }
	| { kind: "refused"; code: SprintRefusalCode }
	| { kind: "invalid"; field: "startDate" | "endDate"; error: string };
export type SprintRefusalCode =
	| "sprints_off"
	| "sprint_ended"
	| "sprint_running"
	| "already_started"
	| "another_running"
	| "not_running"
	| "bad_destination"
	| "version_conflict";

export type SprintActor = {
	user: AuthUser;
	role: string;
	workspaceId: number;
};

// Read the DATE as text so the API never shifts it with the server's zone.
const SPRINT_SELECT = [
	"s.id",
	"s.project_id",
	"s.number",
	"s.name",
	"s.goal",
	sql<string | null>`to_char(s.start_date, 'YYYY-MM-DD')`.as("start_date"),
	sql<string | null>`to_char(s.end_date, 'YYYY-MM-DD')`.as("end_date"),
	"s.started_at",
	"s.ended_at",
	"s.time_zone",
	"s.version",
	// A subquery, because the rows may be locked and an outer join cannot be.
	sql<boolean>`COALESCE(s.end_date < (now() AT TIME ZONE COALESCE((
		SELECT ws.timezone FROM tracker_projects AS p
		JOIN workspace_settings AS ws ON ws.workspace_id = p.workspace_id
		WHERE p.id = s.project_id), 'UTC'))::date, false)`.as("past_end"),
] as const;

export const selectSprints = (dbExec: DBExecutor) =>
	dbExec
		.selectFrom("tracker_sprints as s")
		.select(SPRINT_SELECT)
		.where("s.deleted_at", "is", null);

type SprintRow = Awaited<
	ReturnType<ReturnType<typeof selectSprints>["executeTakeFirstOrThrow"]>
>;

export function serializeSprint(row: SprintRow): Sprint {
	const state = row.ended_at ? "ended" : row.started_at ? "running" : "planned";
	return {
		id: row.id,
		projectId: row.project_id,
		number: row.number,
		name: row.name,
		goal: row.goal,
		startDate: row.start_date,
		endDate: row.end_date,
		startedAt: row.started_at && formatTimestamp(row.started_at),
		endedAt: row.ended_at && formatTimestamp(row.ended_at),
		// Sprints that ended before #413 recorded none.
		timeZone: row.ended_at && (row.time_zone ?? "UTC"),
		state,
		overdue: state === "running" && row.past_end,
		version: row.version,
	};
}

/**
 * Running, then planned, then ended sprints, the latest first; only ended ones
 * while sprint planning is off. `null` when the project is not live.
 */
export async function listSprints(
	workspaceId: number,
	projectId: number,
): Promise<Sprint[] | null> {
	if (!(await liveProject(db, workspaceId, projectId))) return null;
	const rows = await selectSprints(db)
		.innerJoin("tracker_projects as p", "p.id", "s.project_id")
		.where("s.project_id", "=", projectId)
		.where((eb) =>
			eb.or([
				eb("p.sprints_enabled", "=", true),
				eb("s.ended_at", "is not", null),
			]),
		)
		.orderBy(
			sql`CASE WHEN s.ended_at IS NOT NULL THEN 2
			         WHEN s.started_at IS NOT NULL THEN 0 ELSE 1 END`,
		)
		.orderBy("s.ended_at", "desc")
		.orderBy(sql`CASE WHEN s.ended_at IS NULL THEN s.number ELSE -s.number END`)
		.execute();
	return rows.map(serializeSprint);
}

/**
 * Running and planned sprints of the workspace's live projects that plan in
 * sprints, with the project's name, to filter Tasks by.
 */
export const listOpenSprints = (workspaceId: number) =>
	db
		.selectFrom("tracker_sprints as s")
		.innerJoin("tracker_projects as p", "p.id", "s.project_id")
		.select(["s.id", "s.name", "p.name as projectName"])
		.where("p.workspace_id", "=", workspaceId)
		.where("p.deleted_at", "is", null)
		.where("p.archived_at", "is", null)
		.where("p.sprints_enabled", "=", true)
		.where("s.deleted_at", "is", null)
		.where("s.ended_at", "is", null)
		.orderBy("p.name")
		.orderBy("p.id")
		.orderBy(sql`s.started_at IS NULL`)
		.orderBy("s.number")
		.execute();

/** The caller holds the project row, so the answer stays true until commit. */
export async function hasRunningSprint(
	trx: DBTransaction,
	projectId: number,
): Promise<boolean> {
	const running = await trx
		.selectFrom("tracker_sprints")
		.select("id")
		.where("project_id", "=", projectId)
		.where("started_at", "is not", null)
		.where("ended_at", "is", null)
		.executeTakeFirst();
	return running !== undefined;
}

/**
 * Locks the live project and answers whether the actor may change its sprints
 * now. The lock keeps sprint planning on and numbers unique until commit.
 */
export async function lockSprintProject(
	trx: DBTransaction,
	actor: SprintActor,
	projectId: number,
): Promise<SprintRefusal | null> {
	const { workspaceId, user, role } = actor;
	if (!(await liveProject(trx, workspaceId, projectId, { lock: true }))) {
		return { kind: "not_found" };
	}
	const access = await checkProjectManager(
		trx,
		workspaceId,
		user.id,
		role,
		projectId,
	);
	if (access !== "ok") return { kind: access };
	const { sprints_enabled } = await trx
		.selectFrom("tracker_projects")
		.select("sprints_enabled")
		.where("id", "=", projectId)
		.executeTakeFirstOrThrow();
	return sprints_enabled ? null : { kind: "refused", code: "sprints_off" };
}

/** Locks a live sprint after its project, or says why it may not change. */
export async function lockSprint(
	trx: DBTransaction,
	actor: SprintActor,
	sprintId: number,
): Promise<{ row: SprintRow } | { refusal: SprintRefusal }> {
	await shareWorkspaceLock(trx, actor.workspaceId);
	const found = await trx
		.selectFrom("tracker_sprints as s")
		.innerJoin("tracker_projects as p", "p.id", "s.project_id")
		.select("s.project_id")
		.where("s.id", "=", sprintId)
		.where("s.deleted_at", "is", null)
		.where("p.workspace_id", "=", actor.workspaceId)
		.executeTakeFirst();
	if (!found) return { refusal: { kind: "not_found" } };
	const refusal = await lockSprintProject(trx, actor, found.project_id);
	if (refusal) return { refusal };
	const row = await selectSprints(trx)
		.where("s.id", "=", sprintId)
		.forNoKeyUpdate()
		.executeTakeFirst();
	return row ? { row } : { refusal: { kind: "not_found" } };
}
