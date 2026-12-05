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
}

const LOADING: NewTaskColumnsState = { status: "loading", items: [] };

/**
 * Board columns for one workspace. Fetches on workspace change only. A request
 * sequence guard drops responses from superseded requests, and the returned
 * state is "loading" (never the previous workspace's columns) until the
 * response for the current workspace arrives.
 */
export function useMyWorkNewTaskColumns(workspaceId: number | null): {
	columns: NewTaskColumnsState;
	reload: () => void;
} {
	const [loaded, setLoaded] = useState<Loaded>({
		workspaceId: null,
		...LOADING,
	});
	const seq = useRef(0);

	const load = useCallback((id: number | null) => {
		const mine = ++seq.current;
		if (id === null) return;
		setLoaded({ workspaceId: id, ...LOADING });
		api.getBoard(id).then(
			(board) => {
				if (seq.current !== mine) return;
				setLoaded({ workspaceId: id, status: "ready", items: board.columns });
			},
			() => {
				if (seq.current !== mine) return;
				setLoaded({ workspaceId: id, status: "failed", items: [] });
			},
		);
	}, []);

	useEffect(() => {
		load(workspaceId);
		return () => {
			seq.current++;
		};
	}, [workspaceId, load]);

	const reload = useCallback(() => load(workspaceId), [workspaceId, load]);
	const columns =
		loaded.workspaceId === workspaceId
			? { status: loaded.status, items: loaded.items }
			: LOADING;
	return { columns, reload };
}
