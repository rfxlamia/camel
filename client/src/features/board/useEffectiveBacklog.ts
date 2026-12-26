// #472 (AC10): a create form judges the Backlog of the workflow its project
// uses, which can differ from the one on screen.
import { useEffect, useState } from "react";
import { api } from "../../api";
import type { Column } from "../../types";
import { taskBacklog } from "./taskBacklog";

/**
 * The Backlog to judge, or undefined while the other project's is not known.
 * `owner` is the project whose own columns are on screen, else null, and
 * `shown` their Backlog. `own` lists the projects with columns of their own,
 * once known. `revision` changes with every Board refresh.
 */
export function useEffectiveBacklog({
	workspaceId,
	projectId,
	owner,
	shown,
	own,
	revision,
}: {
	workspaceId: number | null;
	projectId: number | null;
	owner: number | null;
	shown: Column | null;
	own: readonly number[] | undefined;
	revision: unknown;
}): Column | null | undefined {
	// With the workspace's columns on screen, a project that inherits them has
	// its Backlog there already.
	const inherits =
		owner === null && own !== undefined && !own.includes(projectId ?? 0);
	const other =
		projectId !== null && projectId !== owner && !inherits ? projectId : null;
	const key = other === null ? null : `${workspaceId}:${other}`;
	const [loaded, setLoaded] = useState<{
		key: string;
		backlog: Column | null;
	}>();
	// Forgotten once unused: a later use must not trust an old answer.
	if (key === null && loaded !== undefined) setLoaded(undefined);

	// biome-ignore lint/correctness/useExhaustiveDependencies: a refreshed Board can have filled or freed that Backlog.
	useEffect(() => {
		if (workspaceId === null || other === null || key === null) return;
		let live = true;
		api.getBoard(workspaceId, { projectId: other }).then(
			(board) => {
				if (live) setLoaded({ key, backlog: taskBacklog(board.columns) });
			},
			() => {
				// Unjudged: the server refuses what does not fit.
			},
		);
		return () => {
			live = false;
		};
	}, [workspaceId, other, key, revision]);

	if (other === null) return shown;
	return loaded?.key === key ? loaded.backlog : undefined;
}
