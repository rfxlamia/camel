import { Router } from "express";
import { sql } from "kysely";
import { z } from "zod";
import { positionBetween } from "../../core/position.js";
import { db } from "../../db/kysely.js";
import { shareWorkspaceLock } from "../../lib/workspace-mutation-lock.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { publishEvent } from "../../realtime.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { trackerProjectActivityRouter } from "./tracker-project-activity.js";
import { trackerProjectArchiveRouter } from "./tracker-project-archive.js";
import { trackerProjectDeleteRouter } from "./tracker-project-delete-routes.js";
import {
	appointManager,
	checkProjectManager,
	loadProjectAccess,
	manageRefusal,
	trackerProjectManagersRouter,
} from "./tracker-project-managers.js";
import {
	isProjectNameTaken,
	loadPhasesForProjects,
	PROJECT_COLUMNS,
	PROJECT_NAME_TAKEN,
	PROJECT_VERSION_CONFLICT,
	recordProjectActivity,
	serializeProject,
} from "./tracker-project-serialize.js";
import { trackerProjectSettingsRouter } from "./tracker-project-settings.js";
import { trackerProjectWorkflowRouter } from "./tracker-project-workflow.js";
import { trackerProjectWorkflowReturnRouter } from "./tracker-project-workflow-return.js";
import {
	cardDescriptionField,
	nameField,
	projectIconField,
	projectIdParam,
	requiredVersion,
} from "./tracker-schemas.js";

export const trackerProjectsRouter = Router({ mergeParams: true });
trackerProjectsRouter.use(trackerProjectSettingsRouter);
trackerProjectsRouter.use(trackerProjectManagersRouter);
trackerProjectsRouter.use(trackerProjectArchiveRouter);
trackerProjectsRouter.use(trackerProjectDeleteRouter);
trackerProjectsRouter.use(trackerProjectWorkflowRouter);
trackerProjectsRouter.use(trackerProjectWorkflowReturnRouter);
trackerProjectsRouter.use(trackerProjectActivityRouter);

const listQuery = z.object({
	archived: z
		.enum(["true", "false"], { error: "archived must be true or false" })
		.optional(),
});

/** The live projects, or with `?archived=true` the archived ones (#564). */
trackerProjectsRouter.get(
	"/tracker/projects",
	requireWorkspaceMember,
	async (req, res) => {
		const { workspaceId } = req.workspace!;
		const query = parseWith(listQuery, req.query);
		if (!query.ok) return sendValidationError(res, query.body);

		const projects = await db
			.selectFrom("tracker_projects")
			.select(PROJECT_COLUMNS)
			.where("workspace_id", "=", workspaceId)
			.where("deleted_at", "is", null)
			.where(
				"archived_at",
				query.data.archived === "true" ? "is not" : "is",
				null,
			)
			.orderBy("position", "asc")
			// A restored project can share its position with a newer one.
			.orderBy("id", "asc")
			.execute();

		const projectIds = projects.map((p) => p.id);
		const [phasesByProject, accessTo] = await Promise.all([
			loadPhasesForProjects(db, projectIds),
			loadProjectAccess(db, req.user!.id, req.workspace!.role, projectIds),
		]);

		res.json(
			projects.map((project) =>
				serializeProject(
					project,
					phasesByProject.get(project.id) ?? [],
					accessTo(project.id),
				),
			),
		);
	},
);

/** Runs a write of a project's name; the database decides who has it. */
async function uniqueName<T>(write: () => Promise<T>) {
	try {
		return await write();
	} catch (error) {
		if (isProjectNameTaken(error)) return "name_taken" as const;
		throw error;
	}
}

trackerProjectsRouter.post(
	"/tracker/projects",
	requireWorkspaceMember,
	async (req, res) => {
		const { workspaceId, role } = req.workspace!;
		const actor = req.user!;

		const parsedName = parseWith(nameField, req.body?.name);
		if (!parsedName.ok) return sendValidationError(res, parsedName.body);
		const trimmedName = parsedName.data;

		const parsedIcon = parseWith(projectIconField, req.body?.icon);
		if (!parsedIcon.ok) return sendValidationError(res, parsedIcon.body);
		const icon = parsedIcon.data ?? null;

		const inserted = await uniqueName(() =>
			db.transaction().execute(async (trx) => {
				await trx
					.selectFrom("workspaces")
					.select("id")
					.where("id", "=", workspaceId)
					.forUpdate()
					.executeTakeFirstOrThrow();

				// Lock is held before this read so concurrent creates can't both
				// compute the same max(position) and insert colliding positions.
				const positionRow = await trx
					.selectFrom("tracker_projects")
					.select(sql<number | null>`max(position)`.as("max_position"))
					.where("workspace_id", "=", workspaceId)
					.where("deleted_at", "is", null)
					.executeTakeFirstOrThrow();

				const position = positionBetween(
					positionRow.max_position ?? null,
					null,
				);

				const row = await trx
					.insertInto("tracker_projects")
					.values({
						workspace_id: workspaceId,
						name: trimmedName,
						icon,
						position,
						// Projects of before have none, which reads as List (#471).
						default_view: "timeline",
					})
					.returning(PROJECT_COLUMNS)
					.executeTakeFirstOrThrow();

				await recordProjectActivity(
					trx,
					actor,
					workspaceId,
					"tracker_project_created",
					{
						payload: { projectId: row.id, name: trimmedName, icon },
					},
				);

				await appointManager(trx, workspaceId, row.id, actor.id);
				const accessTo = await loadProjectAccess(trx, actor.id, role, [row.id]);
				return { created: row, access: accessTo(row.id) };
			}),
		);
		if (inserted === "name_taken") {
			return res.status(409).json(PROJECT_NAME_TAKEN);
		}
		const { created, access } = inserted;

		await publishEvent(workspaceId, {
			type: "tracker.project.created",
			actor,
		});
		res.status(201).json(serializeProject(created, [], access));
	},
);

trackerProjectsRouter.patch(
	"/tracker/projects/:id",
	requireWorkspaceMember,
	async (req, res) => {
		const { workspaceId, role } = req.workspace!;
		const actor = req.user!;

		const parsedProjectId = parseWith(projectIdParam, req.params.id);
		if (!parsedProjectId.ok) {
			return sendValidationError(res, parsedProjectId.body);
		}
		const projectId = parsedProjectId.data;

		const parsedName = parseWith(nameField, req.body?.name);
		if (!parsedName.ok) return sendValidationError(res, parsedName.body);
		const trimmedName = parsedName.data;

		const parsedVersion = parseWith(requiredVersion, req.body?.version);
		if (!parsedVersion.ok) return sendValidationError(res, parsedVersion.body);
		const version = parsedVersion.data;

		const parsedIcon = parseWith(projectIconField, req.body?.icon);
		if (!parsedIcon.ok) return sendValidationError(res, parsedIcon.body);
		const icon = parsedIcon.data;

		const parsedDescription = parseWith(
			cardDescriptionField.optional(),
			req.body?.description,
		);
		if (!parsedDescription.ok) {
			return sendValidationError(res, parsedDescription.body);
		}
		const description = parsedDescription.data;

		const result = await uniqueName(() =>
			db.transaction().execute(async (trx) => {
				await shareWorkspaceLock(trx, workspaceId);
				const access = await checkProjectManager(
					trx,
					workspaceId,
					actor.id,
					role,
					projectId,
				);
				if (access !== "ok") return access;
				const project = await trx
					.updateTable("tracker_projects")
					.set({
						name: trimmedName,
						...(icon !== undefined ? { icon } : {}),
						...(description !== undefined ? { description } : {}),
						version: sql`version + 1`,
						updated_at: sql`now()`,
					})
					.where("id", "=", projectId)
					.where("workspace_id", "=", workspaceId)
					.where("deleted_at", "is", null)
					.where("version", "=", version)
					.returning(PROJECT_COLUMNS)
					.executeTakeFirst();
				if (!project) return "conflict";
				await recordProjectActivity(
					trx,
					actor,
					workspaceId,
					"tracker_project_updated",
					{
						payload: {
							projectId,
							name: trimmedName,
							...(icon !== undefined ? { icon } : {}),
							...(description !== undefined ? { description } : {}),
						},
					},
				);
				return project;
			}),
		);
		if (result === "name_taken") {
			return res.status(409).json(PROJECT_NAME_TAKEN);
		}

		if (result === "not_found") {
			return res.status(404).json({ error: "Not found" });
		}
		if (result === "forbidden") {
			return res
				.status(403)
				.json(manageRefusal("rename this project or change its icon"));
		}
		if (result === "conflict") {
			return res.status(409).json(PROJECT_VERSION_CONFLICT);
		}

		await publishEvent(workspaceId, {
			type: "tracker.project.updated",
			actor,
		});

		const [phasesByProject, accessTo] = await Promise.all([
			loadPhasesForProjects(db, [projectId]),
			loadProjectAccess(db, actor.id, role, [projectId]),
		]);
		res.json(
			serializeProject(
				result,
				phasesByProject.get(projectId) ?? [],
				accessTo(projectId),
			),
		);
	},
);
