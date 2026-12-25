import { api } from "../../api";
import type { TrackerProject } from "./trackerTypes";
import { useProjectRows } from "./useProjectRows";

const fetchEpics = async (workspaceId: number, projectId: number) =>
	(await api.listTrackerEpics(workspaceId, projectId)).epics;

/** The live Epics of one project. */
export function useProjectEpics(
	workspaceId: number | null,
	project: TrackerProject | undefined,
) {
	const { rows, loaded, failed, reload, change, remove } = useProjectRows(
		workspaceId,
		project,
		fetchEpics,
	);
	return { epics: rows, loaded, failed, reload, change, remove };
}

export type ProjectEpics = ReturnType<typeof useProjectEpics>;
