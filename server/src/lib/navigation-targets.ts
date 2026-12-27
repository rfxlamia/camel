import { derivePrefix, formatKey } from "../core/tracker-key.js";
export type NavigationKind = "board" | "project" | "task";
export interface NavigationItem {
	kind: NavigationKind;
	targetId: number;
	workspaceId: number;
	title: string;
	href: string;
}
// The same live target catalog authorizes both listing and insertion.
export const NAVIGATION_TARGETS = `SELECT 'board'::text AS kind,w.id AS target_id,w.id AS workspace_id,w.name AS title,'/board'::text AS href,NULL::text AS source,NULL::integer AS key_number,w.name AS workspace_name FROM workspaces w
 UNION ALL SELECT 'project',p.id,p.workspace_id,p.name,'/projects/' || p.id::text,NULL,NULL,w.name FROM tracker_projects p JOIN workspaces w ON w.id=p.workspace_id WHERE p.deleted_at IS NULL AND p.archived_at IS NULL
 UNION ALL SELECT 'task',c.id,c.workspace_id,c.title,'/board/card/' || c.id::text,CASE WHEN c.column_id IS NULL THEN 'tracker' ELSE 'board' END,c.key_number,w.name FROM cards c
 JOIN workspaces w ON w.id=c.workspace_id
 LEFT JOIN columns col ON col.id=c.column_id AND col.workspace_id=c.workspace_id
 WHERE c.deleted_at IS NULL AND c.item_type='task'
 AND NOT EXISTS (SELECT 1 FROM tracker_projects ap WHERE ap.id=c.project_id AND ap.archived_at IS NOT NULL)
 AND ((col.id IS NOT NULL AND col.board_id IS NULL) OR (c.column_id IS NULL AND c.key_number IS NOT NULL))`;
/** Opens a task's drawer over the Board; the client keeps the page it is on. */
export const taskPath = (key: string) =>
	`/board?task=${encodeURIComponent(key)}`;

export interface RawNavigationRow extends NavigationItem {
	source: "tracker" | "board" | null;
	keyNumber: number | null;
	workspaceName: string;
}

export const NAVIGATION_COLUMNS = `t.kind,t.target_id AS "targetId",t.workspace_id AS "workspaceId",t.title,t.href,t.source,t.key_number AS "keyNumber",t.workspace_name AS "workspaceName"`;
export function serializeNavigationTarget({
	source,
	keyNumber,
	workspaceName,
	...item
}: RawNavigationRow): NavigationItem {
	return {
		...item,
		href:
			item.kind === "task" && keyNumber !== null
				? taskPath(formatKey(derivePrefix(workspaceName), keyNumber))
				: item.href,
	};
}
