import type { AuthUser } from "../../auth.js";
import { type DBExecutor, type DBTransaction } from "../../db/kysely.js";
import { recordActivity } from "../../lib/helpers.js";
import {
	formatDate,
	formatTimestamp,
	PHASE_COLUMNS,
	type PhaseRow,
	serializePhase,
} from "./tracker-phase-serialize.js";
import type { ProjectAccess } from "./tracker-project-managers.js";

export const PROJECT_COLUMNS = [
	"id",
	"workspace_id",
	"name",
	"icon",
	"description",
	"start_date",
	"end_date",
	"position",
	"version",
	"sprints_enabled",
	"time_estimates_enabled",
	"default_view",
	"archived_at",
	"created_at",
	"updated_at",
] as const;

export type ProjectRow = {
	id: number;
	workspace_id: number;
	name: string;
	icon: string | null;
	description: string;
	start_date: Date | string | null;
	end_date: Date | string | null;
	position: number;
	version: number;
	sprints_enabled: boolean;
	time_estimates_enabled: boolean;
	default_view: string | null;
	archived_at: Date | null;
	created_at: Date | string;
	updated_at: Date | string;
};

type ProjectActivityEvent =
	| "tracker_project_created"
	| "tracker_project_updated"
	| "tracker_project_deleted"
	| "tracker_project_archived"
	| "tracker_project_unarchived"
	| "tracker_project_restored";

export function serializeProject(
	row: Partial<ProjectRow> & Pick<ProjectRow, "id" | "name" | "version">,
	phases: PhaseRow[] = [],
	access?: ProjectAccess,
) {
	return {
		id: row.id,
		name: row.name,
		icon: row.icon ?? null,
		description: row.description ?? "",
		startDate: formatDate(row.start_date ?? null),
		endDate: formatDate(row.end_date ?? null),
		position: row.position ?? 0,
		version: row.version,
		sprintsEnabled: row.sprints_enabled ?? false,
		timeEstimatesEnabled: row.time_estimates_enabled ?? false,
		defaultView: row.default_view ?? "list",
		/** Set while the project is archived and read only (#564). */
		archivedAt: row.archived_at?.toISOString() ?? null,
		phases: phases.map(serializePhase),
		...access,
		...(row.created_at != null
			? { createdAt: formatTimestamp(row.created_at) }
			: {}),
		...(row.updated_at != null
			? { updatedAt: formatTimestamp(row.updated_at) }
			: {}),
	};
}

/** 409 body for a write that carries an outdated project version. */
export const PROJECT_VERSION_CONFLICT = {
	error: "Someone else updated this project first.",
	code: "version_conflict",
};

/** 409 body for a name that another project has. */
export const PROJECT_NAME_TAKEN = {
	error: "A project with this name already exists. It may be archived.",
	code: "name_taken",
};

/** Names are unique among a workspace's projects that are not deleted. */
export function isProjectNameTaken(error: unknown): boolean {
	const { code, constraint } = (error ?? {}) as Record<string, unknown>;
	return (
		code === "23505" && constraint === "idx_tracker_projects_workspace_name"
	);
}

export async function recordProjectActivity(
	dbExec: DBTransaction,
	actor: AuthUser,
	workspaceId: number,
	eventType: ProjectActivityEvent,
	opts: { payload?: Record<string, unknown> },
): Promise<void> {
	await recordActivity(dbExec, actor, workspaceId, eventType, opts);
}

export async function loadPhasesForProjects(
	dbExec: DBExecutor,
	projectIds: number[],
): Promise<Map<number, PhaseRow[]>> {
	if (projectIds.length === 0) return new Map();

	const rows = await dbExec
		.selectFrom("tracker_phases")
		.select(PHASE_COLUMNS)
		.where("project_id", "in", projectIds)
		.where("deleted_at", "is", null)
		.orderBy("position", "asc")
		.execute();

	const byProject = new Map<number, PhaseRow[]>();
	for (const row of rows) {
		const list = byProject.get(row.project_id) ?? [];
		list.push(row);
		byProject.set(row.project_id, list);
	}
	return byProject;
}
