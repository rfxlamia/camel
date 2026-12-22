import type { DBExecutor } from "../../db/kysely.js";
import { checkCanEditSettings } from "../settings/index.js";

export type ProjectManager = { userId: number; displayName: string };

export type ProjectAccess = {
	managers: ProjectManager[];
	/** Whether the viewer may change this project's shared settings. */
	canManage: boolean;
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
					.select(["pm.project_id", "pm.user_id", "u.display_name"])
					.where("pm.project_id", "in", projectIds)
					.orderBy("pm.created_at", "asc")
					.orderBy("pm.user_id", "asc")
					.execute();
	const managesAll = checkCanEditSettings(viewerRole).allowed;

	return (projectId) => {
		const managers = rows
			.filter((row) => row.project_id === projectId)
			.map((row) => ({ userId: row.user_id, displayName: row.display_name }));
		return {
			managers,
			canManage: managesAll || managers.some((m) => m.userId === viewerId),
		};
	};
}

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
