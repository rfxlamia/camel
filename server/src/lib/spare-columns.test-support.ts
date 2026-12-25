import { pool } from "../db/pool.js";

/**
 * A second Backlog and Done column, placed last. For tests that delete a column
 * or change its role, which the last of each refuses (#472).
 */
export async function insertSpareColumns(workspaceId: number): Promise<void> {
	await pool.query(
		`INSERT INTO columns (workspace_id, title, position, is_done, status_role)
		 VALUES ($1, 'Spare Backlog', 900000, false, 'backlog'),
		        ($1, 'Spare Done', 900001, true, 'in_progress')`,
		[workspaceId],
	);
}
