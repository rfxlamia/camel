import { Router } from "express";
import { sql } from "kysely";
import { z } from "zod";
import type { AuthUser } from "../../auth.js";
import { db } from "../../db/kysely.js";
import { lockWorkspaceMutation } from "../../lib/workspace-mutation-lock.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { publishEvent } from "../../realtime.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import {
	loadProjectAccess,
	manageRefusal,
} from "./tracker-project-managers.js";
import {
	loadPhasesForProjects,
	PROJECT_COLUMNS,
	PROJECT_VERSION_CONFLICT,
	recordProjectActivity,
	serializeProject,
} from "./tracker-project-serialize.js";
import { projectIdParam, requiredVersion } from "./tracker-schemas.js";
import { hasRunningSprint } from "./tracker-sprint-rows.js";

export const trackerProjectSettingsRouter = Router({ mergeParams: true });

const SETTING_COLUMNS = {
	sprintsEnabled: "sprints_enabled",
	timeEstimatesEnabled: "time_estimates_enabled",
	defaultView: "default_view",
} as const;
type SettingName = keyof typeof SETTING_COLUMNS;
const SETTING_NAMES = Object.keys(SETTING_COLUMNS) as SettingName[];

const settingsBody = z
	.object(
		{
			version: requiredVersion,
			sprintsEnabled: z
				.boolean({ error: "sprintsEnabled must be true or false" })
				.optional(),
			timeEstimatesEnabled: z
				.boolean({ error: "timeEstimatesEnabled must be true or false" })
				.optional(),
			defaultView: z
				.enum(
					["board", "list", "timeline", "planning", "overview", "reports"],
					{
						error:
							"defaultView must be board, list, timeline, planning, overview or reports",
					},
				)
				.optional(),
		},
		{ error: "version must be an integer" },
	)
	.refine((body) => SETTING_NAMES.some((name) => body[name] !== undefined), {
		error: "sprintsEnabled, timeEstimatesEnabled or defaultView is required",
	});

type SettingsChange = z.output<typeof settingsBody>;

async function updateSettings(
	workspaceId: number,
	actor: AuthUser,
	role: string,
	projectId: number,
	{ version, ...wanted }: SettingsChange,
) {
	return db.transaction().execute(async (trx) => {
		await lockWorkspaceMutation(trx, workspaceId);
		// NO KEY UPDATE still queues behind a rename or delete, but not behind the
		// key-share locks that phase and item writes hold on the project while
		// they wait for the workspace row.
		const project = await trx
			.selectFrom("tracker_projects")
			.select(PROJECT_COLUMNS)
			.where("id", "=", projectId)
			.where("workspace_id", "=", workspaceId)
			.where("deleted_at", "is", null)
			.forNoKeyUpdate()
			.executeTakeFirst();
		if (!project) return { kind: "not_found" } as const;
		const access = (await loadProjectAccess(trx, actor.id, role, [projectId]))(
			projectId,
		);
		if (!access.canManage) return { kind: "forbidden" } as const;
		if (project.version !== version) return { kind: "conflict" } as const;

		// A project of before stores no view, which means List.
		const current = {
			...project,
			default_view: project.default_view ?? "list",
		};
		const changed = SETTING_NAMES.filter(
			(name) =>
				wanted[name] !== undefined &&
				wanted[name] !== current[SETTING_COLUMNS[name]],
		);
		if (changed.length === 0) {
			return { kind: "unchanged", project, access } as const;
		}
		if (
			changed.includes("sprintsEnabled") &&
			!wanted.sprintsEnabled &&
			(await hasRunningSprint(trx, projectId))
		) {
			return { kind: "sprint_running" } as const;
		}

		const updated = await trx
			.updateTable("tracker_projects")
			.set({
				...Object.fromEntries(
					changed.map((name) => [SETTING_COLUMNS[name], wanted[name]]),
				),
				version: sql`version + 1`,
				updated_at: sql`now()`,
			})
			.where("id", "=", projectId)
			.returning(PROJECT_COLUMNS)
			.executeTakeFirstOrThrow();
		if (updated.time_estimates_enabled) {
			await trx
				.updateTable("tracker_sprints")
				.set({ estimates_used: true })
				.where("project_id", "=", projectId)
				.where("started_at", "is not", null)
				.where("ended_at", "is", null)
				.where("estimates_used", "=", false)
				.execute();
		}

		await recordProjectActivity(
			trx,
			actor,
			workspaceId,
			"tracker_project_updated",
			{
				payload: {
					projectId,
					name: project.name,
					settings: Object.fromEntries(
						changed.map((name) => [
							name,
							{ from: current[SETTING_COLUMNS[name]], to: wanted[name] },
						]),
					),
				},
			},
		);
		return { kind: "updated", project: updated, access } as const;
	});
}

trackerProjectSettingsRouter.patch(
	"/tracker/projects/:id/settings",
	requireWorkspaceMember,
	async (req, res) => {
		const { workspaceId, role } = req.workspace!;
		const actor = req.user!;

		const projectId = parseWith(projectIdParam, req.params.id);
		if (!projectId.ok) return sendValidationError(res, projectId.body);
		const body = parseWith(settingsBody, req.body);
		if (!body.ok) return sendValidationError(res, body.body);

		const result = await updateSettings(
			workspaceId,
			actor,
			role,
			projectId.data,
			body.data,
		);
		if (result.kind === "not_found") {
			return res.status(404).json({ error: "Not found" });
		}
		if (result.kind === "forbidden") {
			return res.status(403).json(manageRefusal("change project settings"));
		}
		if (result.kind === "conflict") {
			return res.status(409).json(PROJECT_VERSION_CONFLICT);
		}
		if (result.kind === "sprint_running") {
			return res.status(409).json({
				error: "End the running sprint first.",
				code: "sprint_running",
			});
		}
		if (result.kind === "updated") {
			await publishEvent(workspaceId, {
				type: "tracker.project.updated",
				actor,
			});
		}

		const phases = await loadPhasesForProjects(db, [projectId.data]);
		res.json(
			serializeProject(
				result.project,
				phases.get(projectId.data),
				result.access,
			),
		);
	},
);
