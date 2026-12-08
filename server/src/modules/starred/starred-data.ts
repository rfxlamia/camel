import type { Pool, PoolClient } from "pg";
import {
	NAVIGATION_COLUMNS,
	NAVIGATION_TARGETS,
	type RawNavigationRow,
	serializeNavigationTarget,
} from "../../lib/navigation-targets.js";
export type StarKind = "board" | "project" | "task";
type Executor = Pick<Pool | PoolClient, "query">;
export interface StarRow {
	kind: StarKind;
	targetId: number;
	workspaceId: number;
	title: string;
	href: string;
}

export async function listStars(
	q: Executor,
	userId: number,
	workspaceId: number,
): Promise<StarRow[]> {
	const { rows } = await q.query<RawNavigationRow>(
		`WITH targets AS (${NAVIGATION_TARGETS})
 SELECT ${NAVIGATION_COLUMNS}
 FROM user_stars s JOIN targets t ON t.kind=s.kind AND t.target_id=s.target_id AND t.workspace_id=s.workspace_id
 JOIN workspace_members wm ON wm.workspace_id=s.workspace_id AND wm.user_id=s.user_id
 WHERE s.user_id=$1 AND s.workspace_id=$2 ORDER BY s.created_at,s.kind,s.target_id`,
		[userId, workspaceId],
	);
	return rows.map(serializeNavigationTarget);
}
export async function setStar(
	q: Executor,
	userId: number,
	workspaceId: number,
	kind: StarKind,
	targetId: number,
	enabled: boolean,
): Promise<boolean> {
	if (enabled) {
		const result = await q.query(
			`WITH targets AS (${NAVIGATION_TARGETS}) INSERT INTO user_stars(user_id,workspace_id,kind,target_id)
   SELECT $1,t.workspace_id,t.kind,t.target_id FROM targets t JOIN workspace_members wm ON wm.workspace_id=t.workspace_id AND wm.user_id=$1
   WHERE t.workspace_id=$2 AND t.kind=$3 AND t.target_id=$4
   ON CONFLICT(user_id,kind,target_id) DO UPDATE SET workspace_id=EXCLUDED.workspace_id RETURNING target_id`,
			[userId, workspaceId, kind, targetId],
		);
		return result.rows.length > 0;
	}
	await q.query(
		`DELETE FROM user_stars s WHERE s.user_id=$1 AND s.workspace_id=$2 AND s.kind=$3 AND s.target_id=$4
  AND EXISTS(SELECT 1 FROM workspace_members wm WHERE wm.workspace_id=s.workspace_id AND wm.user_id=$1)`,
		[userId, workspaceId, kind, targetId],
	);
	return true;
}
