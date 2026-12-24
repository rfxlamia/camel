import { useCallback, useEffect, useRef, useState } from "react";
import type { TrackerProject } from "./trackerTypes";

interface ProjectRow {
	id: number;
	projectId: number;
	version: number;
}

/** Puts one row into a list, unless a newer version is there already. */
function withRow<T extends ProjectRow>(rows: T[], next: T): T[] {
	const shown = rows.find((row) => row.id === next.id);
	if (!shown) return [...rows, next];
	if (shown.version > next.version) return rows;
	return rows.map((row) => (row.id === next.id ? next : row));
}

const NO_ROWS: never[] = [];

/**
 * The live rows of one kind that belong to a project. Loads again when
 * `project` is replaced, which every reload of the page does, and after each
 * change, also a refused one. Only the newest load's answer is kept, and only
 * for the project and the `scope` it is about: the server answers with other
 * rows in another scope. `fetchRows` must keep its identity between renders.
 */
export function useProjectRows<T extends ProjectRow>(
	workspaceId: number | null,
	project: TrackerProject | undefined,
	fetchRows: (workspaceId: number, projectId: number) => Promise<T[]>,
	scope = "all",
) {
	const projectId = project?.id;
	const [list, setList] = useState<{
		projectId: number;
		scope: string;
		rows: T[];
	} | null>(null);
	const [failedId, setFailedId] = useState<number | null>(null);
	const seq = useRef(0);

	const load = useCallback(async () => {
		if (workspaceId === null || projectId === undefined) return;
		const mine = ++seq.current;
		try {
			const rows = await fetchRows(workspaceId, projectId);
			if (mine !== seq.current) return;
			setList({ projectId, scope, rows });
			setFailedId(null);
		} catch {
			if (mine === seq.current) setFailedId(projectId);
		}
	}, [workspaceId, projectId, fetchRows, scope]);

	// A change that ends after the project or `scope` changed loads what is shown now.
	const loadRef = useRef(load);
	useEffect(() => {
		loadRef.current = load;
	}, [load]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: a replaced project signals a reload.
	useEffect(() => {
		void load();
		return () => {
			seq.current++;
		};
	}, [load, project]);

	/** Runs a change and shows its answer; a failure is the caller's to tell. */
	const change = useCallback(async (send: () => Promise<T>) => {
		try {
			const saved = await send();
			setList((prev) =>
				prev?.projectId === saved.projectId
					? { ...prev, rows: withRow(prev.rows, saved) }
					: prev,
			);
			return saved;
		} finally {
			void loadRef.current();
		}
	}, []);

	/** Runs a delete and takes the row out, also when the next load fails. */
	const remove = useCallback(async (id: number, send: () => Promise<void>) => {
		try {
			await send();
			setList(
				(prev) =>
					prev && { ...prev, rows: prev.rows.filter((row) => row.id !== id) },
			);
		} finally {
			void loadRef.current();
		}
	}, []);

	const loaded = list?.projectId === projectId && list?.scope === scope;
	return {
		rows: loaded ? list.rows : (NO_ROWS as T[]),
		loaded,
		failed: failedId !== null && failedId === projectId,
		reload: load,
		change,
		remove,
	};
}
