// Who may change a project's shared parts: Owners, Admins and its managers.
import type { DBExecutor } from "../db/kysely.js";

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
	if (role === "owner" || role === "admin") return "ok";
	const manager = await trx
		.selectFrom("tracker_project_managers")
		.select("user_id")
		.where("project_id", "=", projectId)
		.where("user_id", "=", actorId)
		.executeTakeFirst();
	return manager ? "ok" : "forbidden";
}

/** 403 body for someone who does not manage the project. */
export const manageRefusal = (what: string) => ({
	error: `Only Owners, Admins and this project's managers can ${what}.`,
});
