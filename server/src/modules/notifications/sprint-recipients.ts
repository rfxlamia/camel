import type { DBExecutor } from "../../db/kysely.js";

/**
 * Who hears about a project's sprints (#409): its managers, or the workspace's
 * Owners and Admins when it has none.
 */
export async function sprintNoticeRecipients(
	dbExec: DBExecutor,
	project: { id: number; workspaceId: number },
): Promise<number[]> {
	const managers = await dbExec
		.selectFrom("tracker_project_managers")
		.select("user_id")
		.where("project_id", "=", project.id)
		.orderBy("user_id")
		.execute();
	const people =
		managers.length > 0
			? managers
			: await dbExec
					.selectFrom("workspace_members")
					.select("user_id")
					.where("workspace_id", "=", project.workspaceId)
					.where("role", "in", ["owner", "admin"])
					.orderBy("user_id")
					.execute();
	return people.map(({ user_id }) => user_id);
}
