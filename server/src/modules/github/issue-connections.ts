import type { Transaction } from "kysely";
import { type AuthUser, toUser } from "../../auth.js";
import type { DB } from "../../db/types.js";

export type Connection = {
	connectionId: number;
	workspaceId: number;
	workspaceName: string;
	actor: AuthUser;
};

export async function connectionsForRepo(
	trx: Transaction<DB>,
	repoId: number,
): Promise<Connection[]> {
	const rows = await trx
		.selectFrom("github_repo_connections as c")
		.innerJoin("users as u", "u.id", "c.connected_by")
		.innerJoin("workspaces as w", "w.id", "c.workspace_id")
		// An admin who left the workspace no longer speaks for it.
		.innerJoin("workspace_members as m", (join) =>
			join
				.onRef("m.workspace_id", "=", "c.workspace_id")
				.onRef("m.user_id", "=", "c.connected_by"),
		)
		.select([
			"c.id as connection_id",
			"c.workspace_id",
			"w.name as workspace_name",
			"u.id as user_id",
			"u.username",
			"u.display_name",
		])
		.where("c.repo_id", "=", String(repoId))
		.execute();
	return rows.map((row) => ({
		connectionId: row.connection_id,
		workspaceId: row.workspace_id,
		workspaceName: row.workspace_name,
		actor: toUser({
			id: row.user_id,
			username: row.username,
			display_name: row.display_name,
		}),
	}));
}
