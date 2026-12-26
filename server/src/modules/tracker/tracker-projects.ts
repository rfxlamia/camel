import { Router } from "express";
import { sql } from "kysely";
import { positionBetween } from "../../core/position.js";
import { db } from "../../db/kysely.js";
import { shareWorkspaceLock } from "../../lib/workspace-mutation-lock.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { publishEvent } from "../../realtime.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { trackerProjectActivityRouter } from "./tracker-project-activity.js";
import { deleteProjectTransaction } from "./tracker-project-delete.js";
import {
	appointManager,
	checkProjectManager,
	loadProjectAccess,
	manageRefusal,
	trackerProjectManagersRouter,
} from "./tracker-project-managers.js";
import {
	loadPhasesForProjects,
	PROJECT_COLUMNS,
	PROJECT_VERSION_CONFLICT,
	recordProjectActivity,
	serializeProject,
} from "./tracker-project-serialize.js";
import { trackerProjectSettingsRouter } from "./tracker-project-settings.js";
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
trackerProjectsRouter.use(trackerProjectActivityRouter);

trackerProjectsRouter.get(
	"/tracker/projects",
	requireWorkspaceMember,
	async (req, res) => {
		const { workspaceId } = req.workspace!;

		const projects = await db
			.selectFrom("tracker_projects")
			.select(PROJECT_COLUMNS)
			.where("workspace_id", "=", workspaceId)
			.where("deleted_at", "is", null)
			.orderBy("position", "asc")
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

		const { created, access } = await db.transaction().execute(async (trx) => {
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

			const position = positionBetween(positionRow.max_position ?? null, null);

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
		});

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

		const result = await db.transaction().execute(async (trx) => {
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
		});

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

trackerProjectsRouter.delete(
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

		const released = await deleteProjectTransaction(
			workspaceId,
			actor,
			role,
			projectId,
		);

		if (released.kind === "not_found") {
			return res.status(404).json({ error: "Not found" });
		}
		if (released.kind === "forbidden") {
			return res
				.status(403)
				.json({ error: "Only Owners and Admins can delete a project." });
		}
		if (released.kind === "sprint_running") {
			return res.status(409).json({
				error: "End the running sprint before deleting this project.",
				code: "sprint_running",
			});
		}

		await publishEvent(workspaceId, {
			type: "tracker.project.deleted",
			actor,
		});
		for (const cardId of released.releasedCardIds) {
			await publishEvent(workspaceId, {
				type: "card.updated",
				actor,
				cardId,
			});
		}

		res.status(204).end();
	},
);
