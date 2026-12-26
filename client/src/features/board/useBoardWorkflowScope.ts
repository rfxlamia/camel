// #472 (R3): which workflow the Board shows. A project with columns of its own
// shows those on its Board; everything else shows the workspace's.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Board, Column } from "../../types";

const effective = (ids: readonly number[], project: number | null) =>
	project !== null && ids.includes(project) ? project : null;

export function useBoardWorkflowScope(
	workspaceId: number | null,
	refresh: () => void,
) {
	const [scope, setScope] = useState<number | null>(null);
	const [own, setOwn] = useState<{
		workspaceId: number | null;
		ids: readonly number[];
	}>({ workspaceId: null, ids: [] });
	const scopeRef = useRef(scope);

	/** The project whose own columns are wanted, else null. */
	const wanted = effective(
		own.workspaceId === workspaceId ? own.ids : [],
		scope,
	);
	const wantedRef = useRef(wanted);
	wantedRef.current = wanted;

	const setProjectScope = useCallback((project: number | null) => {
		scopeRef.current = project;
		setScope(project);
	}, []);

	/** Takes an answer's list, and says which workflow is wanted now. */
	const learnOwnWorkflows = useCallback((answered: number, board: Board) => {
		const ids = board.ownWorkflowProjectIds ?? [];
		setOwn((current) =>
			current.workspaceId === answered && current.ids.join() === ids.join()
				? current
				: { workspaceId: answered, ids },
		);
		wantedRef.current = effective(ids, scopeRef.current);
		return wantedRef.current;
	}, []);

	const refreshRef = useRef(refresh);
	refreshRef.current = refresh;
	const loaded = useRef(wanted);
	useEffect(() => {
		if (loaded.current === wanted) return;
		loaded.current = wanted;
		refreshRef.current();
	}, [wanted]);

	/** Columns of another workflow count as not loaded yet. */
	const shownColumns = (columns: Column[] | null) =>
		columns && (columns[0]?.projectId ?? null) === wanted ? columns : null;

	/** Unknown until a Board of this workspace has answered. */
	const ownIds = own.workspaceId === workspaceId ? own.ids : undefined;

	return {
		wantedRef,
		setProjectScope,
		learnOwnWorkflows,
		shownColumns,
		ownIds,
	};
}
