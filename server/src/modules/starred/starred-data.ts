import type { Pool, PoolClient } from "pg";
export type StarKind = "board" | "project";
type Executor = Pick<Pool | PoolClient, "query">;
export interface StarRow {
	kind: StarKind;
	targetId: number;
	workspaceId: number;
	title: string;
	href: string;
}

// The same live target catalog authorizes both listing and insertion.
const TARGETS = `SELECT 'board'::text AS kind,w.id AS target_id,w.id AS workspace_id,w.name AS title,'/board'::text AS href FROM workspaces w
 UNION ALL SELECT 'project',p.id,p.workspace_id,p.name,'/tracker/p/' || p.id::text FROM tracker_projects p WHERE p.deleted_at IS NULL`;

export async function listStars(
	q: Executor,
	userId: number,
	workspaceId: number,
): Promise<StarRow[]> {
	const { rows } = await q.query<StarRow>(
		`WITH targets AS (${TARGETS})
 SELECT s.kind,s.target_id AS "targetId",s.workspace_id AS "workspaceId",t.title,t.href
 FROM user_stars s JOIN targets t ON t.kind=s.kind AND t.target_id=s.target_id AND t.workspace_id=s.workspace_id
 JOIN workspace_members wm ON wm.workspace_id=s.workspace_id AND wm.user_id=s.user_id
 WHERE s.user_id=$1 AND s.workspace_id=$2 ORDER BY s.created_at,s.kind,s.target_id`,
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
			`WITH targets AS (${TARGETS}) INSERT INTO user_stars(user_id,workspace_id,kind,target_id)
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
