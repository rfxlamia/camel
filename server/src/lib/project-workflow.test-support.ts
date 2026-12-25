// Project columns exist only in tests until customizing ships (#472).
import { pool } from "../db/pool.js";

export async function insertProject(workspaceId: number, name: string) {
	const { rows } = await pool.query<{ id: number }>(
		`INSERT INTO tracker_projects (workspace_id, name, position)
		 VALUES ($1, $2, 1024) RETURNING id`,
		[workspaceId, name],
	);
	return rows[0].id;
}

export type ProjectColumn = {
	title: string;
	role?: "backlog" | "todo" | "in_progress";
	isDone?: boolean;
	wipLimit?: number;
};

/** The project's own columns, in the given order. */
export async function insertProjectColumns(
	workspaceId: number,
	projectId: number,
	columns: ProjectColumn[],
) {
	const ids: number[] = [];
	for (const [index, column] of columns.entries()) {
		const { rows } = await pool.query<{ id: number }>(
			`INSERT INTO columns (workspace_id, project_id, title, position, is_done,
			   status_role, wip_limit)
			 VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
			[
				workspaceId,
				projectId,
				column.title,
				(index + 1) * 1024,
				column.isDone ?? false,
				column.role ?? "in_progress",
				column.wipLimit ?? null,
			],
		);
		ids.push(rows[0].id);
	}
	return ids;
}

/** Call once the workspace's cards and columns are gone. */
export async function deleteProjects(workspaceId: number) {
	await pool.query("DELETE FROM tracker_projects WHERE workspace_id = $1", [
		workspaceId,
	]);
}
