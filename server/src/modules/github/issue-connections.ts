import { sql, type Transaction } from "kysely";
import { type AuthUser, toUser } from "../../auth.js";
import type { DB } from "../../db/types.js";

/** Roles whose connection still syncs issues (#269). */
export const SYNC_ROLES = ["owner", "admin"] as const;

export type Connection = {
	connectionId: number;
	workspaceId: number;
	workspaceName: string;
	connectedAt: Date;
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
		// An admin who left the workspace, or was demoted, no longer speaks for it.
		.innerJoin("workspace_members as m", (join) =>
			join
				.onRef("m.workspace_id", "=", "c.workspace_id")
				.onRef("m.user_id", "=", "c.connected_by")
				.on("m.role", "in", SYNC_ROLES),
		)
		.select([
			"c.id as connection_id",
			"c.workspace_id",
			"c.created_at as connected_at",
			"w.name as workspace_name",
			"u.id as user_id",
			"u.username",
			"u.display_name",
		])
		.where("c.repo_id", "=", String(repoId))
		.orderBy("c.id")
		// Hold the connection rows (only these) until the delivery commits, so
		// connecting another repo or disconnecting waits for it, and a delivery
		// that waited on such a change re-reads the row and skips it (#269).
		.modifyEnd(sql`for share of c`)
		.execute();
	return rows.map((row) => ({
		connectionId: row.connection_id,
		workspaceId: row.workspace_id,
		workspaceName: row.workspace_name,
		connectedAt: row.connected_at,
		actor: toUser({
			id: row.user_id,
			username: row.username,
			display_name: row.display_name,
		}),
	}));
}
