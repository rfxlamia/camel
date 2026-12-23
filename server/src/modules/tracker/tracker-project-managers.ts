import { type Request, type Response, Router } from "express";
import { type DBExecutor, db } from "../../db/kysely.js";
import { lockWorkspaceMutation } from "../../lib/workspace-mutation-lock.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { publishEvent } from "../../realtime.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { positiveIdParam } from "../../validators/schemas.js";
import { checkCanEditSettings } from "../settings/index.js";
import { recordProjectActivity } from "./tracker-project-serialize.js";
import { projectIdParam } from "./tracker-schemas.js";

export const trackerProjectManagersRouter = Router({ mergeParams: true });

export type ProjectManager = {
	userId: number;
	/** Null until a person who signed up with a provider picks one. */
	username: string | null;
	displayName: string;
};

export type ProjectAccess = {
	managers: ProjectManager[];
	/** Whether the viewer may change this project's shared settings. */
	canManage: boolean;
	/** Whether the viewer may appoint and remove managers. */
	canAppoint: boolean;
};

/** Looks up each project's managers and whether this viewer may manage it. */
export async function loadProjectAccess(
	dbExec: DBExecutor,
	viewerId: number,
	viewerRole: string,
	projectIds: number[],
): Promise<(projectId: number) => ProjectAccess> {
	const rows =
		projectIds.length === 0
			? []
			: await dbExec
					.selectFrom("tracker_project_managers as pm")
					.innerJoin("users as u", "u.id", "pm.user_id")
					.select([
						"pm.project_id",
						"pm.user_id",
						"u.username",
						"u.display_name",
					])
					.where("pm.project_id", "in", projectIds)
					.orderBy("pm.created_at", "asc")
					.orderBy("pm.user_id", "asc")
					.execute();
	const canAppoint = checkCanEditSettings(viewerRole).allowed;

	return (projectId) => {
		const managers = rows
			.filter((row) => row.project_id === projectId)
			.map((row) => ({
				userId: row.user_id,
				username: row.username,
				displayName: row.display_name,
			}));
		return {
			managers,
			canManage: canAppoint || managers.some((m) => m.userId === viewerId),
			canAppoint,
		};
	};
}

/**
 * Whether the actor may change this project's shared parts. Call with the
 * workspace row locked (`shareWorkspaceLock` is enough): removing a manager
 * waits for that lock, so the answer holds until commit.
 */
export async function checkProjectManager(
	trx: DBExecutor,
	workspaceId: number,
	actorId: number,
	role: string,
	projectId: number,
): Promise<"ok" | "not_found" | "forbidden"> {
	const project = await trx
		.selectFrom("tracker_projects")
		.select("id")
		.where("id", "=", projectId)
		.where("workspace_id", "=", workspaceId)
		.where("deleted_at", "is", null)
		.executeTakeFirst();
	if (!project) return "not_found";
	const accessTo = await loadProjectAccess(trx, actorId, role, [projectId]);
	return accessTo(projectId).canManage ? "ok" : "forbidden";
}

/** 403 body for someone who does not manage the project. */
export const manageRefusal = (what: string) => ({
	error: `Only Owners, Admins and this project's managers can ${what}.`,
});

/**
 * Makes a workspace member a manager of the project; false when they are not a
 * member. Call with the workspace row locked, so the membership cannot end
 * between the check and the insert.
 */
export async function appointManager(
	trx: DBExecutor,
	workspaceId: number,
	projectId: number,
	userId: number,
): Promise<boolean> {
	const member = await trx
		.selectFrom("workspace_members")
		.select("user_id")
		.where("workspace_id", "=", workspaceId)
		.where("user_id", "=", userId)
		.executeTakeFirst();
	if (!member) return false;
	await trx
		.insertInto("tracker_project_managers")
		.values({
			project_id: projectId,
			workspace_id: workspaceId,
			user_id: userId,
		})
		.onConflict((oc) => oc.columns(["project_id", "user_id"]).doNothing())
		.execute();
	return true;
}

const userIdParam = positiveIdParam("invalid user id");

type ManagerChange =
	| { kind: "ok"; managers: ProjectManager[]; changed: boolean }
	| { kind: "error"; status: 403 | 404; error: string };

const refuse = (status: 403 | 404, error: string): ManagerChange => ({
	kind: "error",
	status,
	error,
});

/** Adds or removes one manager. Being in the wanted state already is a no-op. */
async function setManager(
	req: Request,
	projectId: number,
	userId: number,
	wanted: boolean,
): Promise<ManagerChange> {
	const { workspaceId, role } = req.workspace!;
	const actor = req.user!;
	return db.transaction().execute(async (trx) => {
		// Project delete and member removal take this lock too, so neither the
		// project nor the membership can disappear before commit.
		await lockWorkspaceMutation(trx, workspaceId);
		const project = await trx
			.selectFrom("tracker_projects")
			.select("name")
			.where("id", "=", projectId)
			.where("workspace_id", "=", workspaceId)
			.where("deleted_at", "is", null)
			.executeTakeFirst();
		if (!project) return refuse(404, "Not found");
		if (!checkCanEditSettings(role).allowed) {
			return refuse(403, "Only Owners and Admins can change Project Managers.");
		}

		const readManagers = async () =>
			(await loadProjectAccess(trx, actor.id, role, [projectId]))(projectId)
				.managers;
		const before = await readManagers();
		const current = before.find((manager) => manager.userId === userId);
		if (Boolean(current) === wanted) {
			return { kind: "ok", managers: before, changed: false };
		}

		if (wanted) {
			if (!(await appointManager(trx, workspaceId, projectId, userId))) {
				return refuse(404, "That person is not in this workspace.");
			}
		} else {
			await trx
				.deleteFrom("tracker_project_managers")
				.where("project_id", "=", projectId)
				.where("user_id", "=", userId)
				.execute();
		}
		const managers = await readManagers();
		const person =
			current ?? managers.find((manager) => manager.userId === userId);
		await recordProjectActivity(
			trx,
			actor,
			workspaceId,
			"tracker_project_updated",
			{
				payload: {
					projectId,
					name: project.name,
					[wanted ? "managerAdded" : "managerRemoved"]: person,
				},
			},
		);
		return { kind: "ok", managers, changed: true };
	});
}

const changeManager =
	(wanted: boolean) => async (req: Request, res: Response) => {
		const projectId = parseWith(projectIdParam, req.params.id);
		if (!projectId.ok) return sendValidationError(res, projectId.body);
		const userId = parseWith(userIdParam, req.params.userId);
		if (!userId.ok) return sendValidationError(res, userId.body);

		const result = await setManager(req, projectId.data, userId.data, wanted);
		if (result.kind === "error") {
			return res.status(result.status).json({ error: result.error });
		}
		if (result.changed) {
			await publishEvent(req.workspace!.workspaceId, {
				type: "tracker.project.updated",
				actor: req.user!,
			});
		}
		res.json({ managers: result.managers });
	};

trackerProjectManagersRouter
	.route("/tracker/projects/:id/managers/:userId")
	.all(requireWorkspaceMember)
	.put(changeManager(true))
	.delete(changeManager(false));
