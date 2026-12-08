import type { Pool, PoolClient } from "pg";
import { derivePrefix, formatKey } from "../../core/tracker-key.js";
export type StarKind = "board" | "project" | "task";
type Executor = Pick<Pool | PoolClient, "query">;
export interface StarRow {
	kind: StarKind;
	targetId: number;
	workspaceId: number;
	title: string;
	href: string;
}

// The same live target catalog authorizes both listing and insertion.
const TARGETS = `SELECT 'board'::text AS kind,w.id AS target_id,w.id AS workspace_id,w.name AS title,'/board'::text AS href,NULL::text AS source,NULL::integer AS key_number,w.name AS workspace_name FROM workspaces w
 UNION ALL SELECT 'project',p.id,p.workspace_id,p.name,'/tracker/p/' || p.id::text,NULL,NULL,w.name FROM tracker_projects p JOIN workspaces w ON w.id=p.workspace_id WHERE p.deleted_at IS NULL
 UNION ALL SELECT 'task',c.id,c.workspace_id,c.title,'/board/card/' || c.id::text,CASE WHEN c.column_id IS NULL THEN 'tracker' ELSE 'board' END,c.key_number,w.name FROM cards c JOIN workspaces w ON w.id=c.workspace_id WHERE c.deleted_at IS NULL AND (c.column_id IS NOT NULL OR c.key_number IS NOT NULL)`;
interface RawStarRow extends StarRow {
	source: "tracker" | "board" | null;
	keyNumber: number | null;
	workspaceName: string;
}

export async function listStars(
	q: Executor,
	userId: number,
	workspaceId: number,
): Promise<StarRow[]> {
	const { rows } = await q.query<RawStarRow>(
		`WITH targets AS (${TARGETS})
 SELECT s.kind,s.target_id AS "targetId",s.workspace_id AS "workspaceId",t.title,t.href,t.source,t.key_number AS "keyNumber",t.workspace_name AS "workspaceName"
 FROM user_stars s JOIN targets t ON t.kind=s.kind AND t.target_id=s.target_id AND t.workspace_id=s.workspace_id
 JOIN workspace_members wm ON wm.workspace_id=s.workspace_id AND wm.user_id=s.user_id
 WHERE s.user_id=$1 AND s.workspace_id=$2 ORDER BY s.created_at,s.kind,s.target_id`,
		[userId, workspaceId],
	);
	return rows.map(({ source, keyNumber, workspaceName, ...star }) => ({
		...star,
		href:
			source === "tracker"
				? `/tracker/${encodeURIComponent(formatKey(derivePrefix(workspaceName), keyNumber!))}`
				: star.href,
	}));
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
