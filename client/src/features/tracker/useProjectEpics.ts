import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../api";
import type { TrackerEpic, TrackerProject } from "./trackerTypes";

/** Puts one Epic into a list, unless a newer version is there already. */
function withEpic(epics: TrackerEpic[], next: TrackerEpic): TrackerEpic[] {
	const shown = epics.find((epic) => epic.id === next.id);
	if (!shown) return [...epics, next];
	if (shown.version > next.version) return epics;
	return epics.map((epic) => (epic.id === next.id ? next : epic));
}

const NO_EPICS: TrackerEpic[] = [];

/**
 * The live Epics of one project. Loads again when `project` is replaced, which
 * every reload of the page does, and after each change, also a refused one.
 * Only the newest load's answer is kept, and only for the project it is about.
 */
export function useProjectEpics(
	workspaceId: number | null,
	project: TrackerProject | undefined,
) {
	const projectId = project?.id;
	const [list, setList] = useState<{
		projectId: number;
		epics: TrackerEpic[];
	} | null>(null);
	const [failedId, setFailedId] = useState<number | null>(null);
	const seq = useRef(0);

	const load = useCallback(async () => {
		if (workspaceId === null || projectId === undefined) return;
		const mine = ++seq.current;
		try {
			const { epics } = await api.listTrackerEpics(workspaceId, projectId);
			if (mine !== seq.current) return;
			setList({ projectId, epics });
			setFailedId(null);
		} catch {
			if (mine === seq.current) setFailedId(projectId);
		}
	}, [workspaceId, projectId]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: a replaced project signals a reload.
	useEffect(() => {
		void load();
		return () => {
			seq.current++;
		};
	}, [load, project]);

	/** Runs a change and shows its answer; a failure is the caller's to tell. */
	const change = useCallback(
		async (send: () => Promise<TrackerEpic>) => {
			try {
				const saved = await send();
				setList((prev) =>
					prev?.projectId === saved.projectId
						? { ...prev, epics: withEpic(prev.epics, saved) }
						: prev,
				);
				return saved;
			} finally {
				void load();
			}
		},
		[load],
	);

	const loaded = list !== null && list.projectId === projectId;
	return {
		epics: loaded ? list.epics : NO_EPICS,
		loaded,
		failed: failedId !== null && failedId === projectId,
		reload: load,
		change,
	};
}

export type ProjectEpics = ReturnType<typeof useProjectEpics>;
