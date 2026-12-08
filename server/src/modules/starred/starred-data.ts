import type { Pool, PoolClient } from "pg";
export type StarKind = "board";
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
	const { rows } = await q.query<StarRow>(
		`SELECT s.kind, s.target_id AS "targetId", s.workspace_id AS "workspaceId", w.name AS title, '/board' AS href
 FROM user_stars s JOIN workspaces w ON w.id=s.workspace_id
 JOIN workspace_members wm ON wm.workspace_id=s.workspace_id AND wm.user_id=s.user_id
 WHERE s.user_id=$1 AND s.workspace_id=$2 AND s.kind='board' AND s.target_id=w.id
 ORDER BY s.created_at,s.target_id`,
		[userId, workspaceId],
	);
	return rows;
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
			`INSERT INTO user_stars(user_id,workspace_id,kind,target_id)
   SELECT $1,w.id,$3,$4 FROM workspaces w
   JOIN workspace_members wm ON wm.workspace_id=w.id AND wm.user_id=$1
   WHERE w.id=$2 AND $3='board' AND w.id=$4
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
