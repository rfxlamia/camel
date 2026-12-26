// #564: archiving a project and bringing it back. Every member of the workspace
// may do both. The database refuses other changes while it is archived.
import { type Request, type Response, Router } from "express";
import { sql } from "kysely";
import type { AuthUser } from "../../auth.js";
import { type DBTransaction, db } from "../../db/kysely.js";
import { lockWorkspaceMutation } from "../../lib/workspace-mutation-lock.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { publishEvent } from "../../realtime.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { loadProjectAccess } from "./tracker-project-managers.js";
import {
	loadPhasesForProjects,
	PROJECT_COLUMNS,
	recordProjectActivity,
	serializeProject,
} from "./tracker-project-serialize.js";
import { projectIdParam } from "./tracker-schemas.js";
import { hasRunningSprint } from "./tracker-sprint-rows.js";

export const trackerProjectArchiveRouter = Router({ mergeParams: true });

/**
 * Its Board Tasks stop counting as current work, as deleted ones do, and past
 * figures keep them. The clock is read now and not at the start of the
 * transaction, which may have waited while one of them was completed.
 */
const openPeriods = (projectId: number) => sql`
	INSERT INTO card_flow_absences
		(workspace_id, project_id, card_id, created_at, started_at, done_at, left_at)
	SELECT workspace_id, project_id, id, created_at, started_at, done_at,
		clock_timestamp()
	FROM cards
	WHERE project_id = ${projectId} AND item_type = 'task'
		AND column_id IS NOT NULL AND deleted_at IS NULL
	ON CONFLICT (card_id) WHERE returned_at IS NULL DO NOTHING`;

/** Not those of Tasks in Trash, which left on their own. */
const closePeriods = (projectId: number) => sql`
	UPDATE card_flow_absences AS a SET returned_at = clock_timestamp()
	FROM cards AS c
	WHERE c.id = a.card_id AND a.returned_at IS NULL
		AND c.project_id = ${projectId} AND c.item_type = 'task'
		AND c.column_id IS NOT NULL AND c.deleted_at IS NULL`;

async function setArchived(
	trx: DBTransaction,
	workspaceId: number,
	actor: AuthUser,
	projectId: number,
	archive: boolean,
) {
	// Alone in the workspace: no sprint starts and no Task joins meanwhile.
	await lockWorkspaceMutation(trx, workspaceId);
	const project = await trx
		.selectFrom("tracker_projects")
		.select(PROJECT_COLUMNS)
		.where("id", "=", projectId)
		.where("workspace_id", "=", workspaceId)
		.where("deleted_at", "is", null)
		.forNoKeyUpdate()
		.executeTakeFirst();
	if (!project) return "not_found";
	if ((project.archived_at !== null) === archive) {
		return { project, changed: false };
	}
	if (archive && (await hasRunningSprint(trx, projectId))) {
		return "sprint_running";
	}
	const updated = await trx
		.updateTable("tracker_projects")
		.set({
			archived_at: archive ? sql`now()` : null,
			version: sql`version + 1`,
			updated_at: sql`now()`,
		})
		.where("id", "=", projectId)
		.returning(PROJECT_COLUMNS)
		.executeTakeFirstOrThrow();
	await (archive ? openPeriods : closePeriods)(projectId).execute(trx);
	await recordProjectActivity(
		trx,
		actor,
		workspaceId,
		archive ? "tracker_project_archived" : "tracker_project_unarchived",
		{ payload: { projectId, name: project.name } },
	);
	return { project: updated, changed: true };
}

const handler = (archive: boolean) => async (req: Request, res: Response) => {
	const { workspaceId, role } = req.workspace!;
	const actor = req.user!;
	const parsed = parseWith(projectIdParam, req.params.id);
	if (!parsed.ok) return sendValidationError(res, parsed.body);
	const projectId = parsed.data;

	const result = await db
		.transaction()
		.execute((trx) => setArchived(trx, workspaceId, actor, projectId, archive));
	if (result === "not_found") {
		return res.status(404).json({ error: "Not found" });
	}
	if (result === "sprint_running") {
		return res.status(409).json({
			error: "End the running sprint before archiving this project.",
			code: "sprint_running",
		});
	}
	if (result.changed) {
		await publishEvent(workspaceId, {
			type: archive ? "tracker.project.archived" : "tracker.project.unarchived",
			actor,
		});
	}
	const [phases, accessTo] = await Promise.all([
		loadPhasesForProjects(db, [projectId]),
		loadProjectAccess(db, actor.id, role, [projectId]),
	]);
	res.json(
		serializeProject(
			result.project,
			phases.get(projectId),
			accessTo(projectId),
		),
	);
};

trackerProjectArchiveRouter.post(
	"/tracker/projects/:id/archive",
	requireWorkspaceMember,
	handler(true),
);
trackerProjectArchiveRouter.post(
	"/tracker/projects/:id/unarchive",
	requireWorkspaceMember,
	handler(false),
);
