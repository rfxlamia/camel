import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../api";
import type { Column } from "../board";

export type NewTaskColumnsStatus = "loading" | "ready" | "failed";

export interface NewTaskColumnsState {
	status: NewTaskColumnsStatus;
	items: Column[];
}

interface Loaded extends NewTaskColumnsState {
	workspaceId: number | null;
	projectId: number | null;
}

const LOADING: NewTaskColumnsState = { status: "loading", items: [] };

/**
 * Board columns for one workspace, those of the chosen project's workflow
 * (#472). Fetches when the workspace or that workflow changes: a project on the
 * workspace's columns needs no Board of its own. A request sequence guard drops responses
 * from superseded requests, and the returned state is "loading" (never other
 * columns) until the response for the current choice arrives.
 */
export function useMyWorkNewTaskColumns(
	workspaceId: number | null,
	projectId: number | null = null,
): {
	columns: NewTaskColumnsState;
	reload: () => void;
} {
	const [loaded, setLoaded] = useState<Loaded>({
		workspaceId: null,
		projectId: null,
		...LOADING,
	});
	const seq = useRef(0);
	/** The projects with columns of their own, from the latest answer. */
	const [own, setOwn] = useState<{
		workspaceId: number | null;
		ids: readonly number[];
	}>({ workspaceId: null, ids: [] });
	const effective =
		projectId !== null &&
		own.workspaceId === workspaceId &&
		own.ids.includes(projectId)
			? projectId
			: null;

	const load = useCallback((id: number | null, project: number | null) => {
		const mine = ++seq.current;
		if (id === null) return;
		const of = { workspaceId: id, projectId: project };
		setLoaded({ ...of, ...LOADING });
		const request =
			project === null
				? api.getBoard(id)
				: api.getBoard(id, { projectId: project });
		request.then(
			(board) => {
				if (seq.current !== mine) return;
				const ids = board.ownWorkflowProjectIds ?? [];
				setOwn((now) =>
					now.workspaceId === id && now.ids.join() === ids.join()
						? now
						: { workspaceId: id, ids },
				);
				setLoaded({ ...of, status: "ready", items: board.columns });
			},
			() => {
				if (seq.current !== mine) return;
				setLoaded({ ...of, status: "failed", items: [] });
			},
		);
	}, []);

	useEffect(() => {
		load(workspaceId, effective);
		return () => {
			seq.current++;
		};
	}, [workspaceId, effective, load]);

	const reload = useCallback(
		() => load(workspaceId, effective),
		[workspaceId, effective, load],
	);
	const columns =
		loaded.workspaceId === workspaceId && loaded.projectId === effective
			? { status: loaded.status, items: loaded.items }
			: LOADING;
	return { columns, reload };
}
