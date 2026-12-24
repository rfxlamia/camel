import { api } from "../../api";
import type { TrackerProject } from "./trackerTypes";
import { useProjectRows } from "./useProjectRows";

const fetchSprints = async (workspaceId: number, projectId: number) =>
	(await api.listTrackerSprints(workspaceId, projectId)).sprints;

/** The sprints of one project, ended ones too; none while planning is off. */
export function useProjectSprints(
	workspaceId: number | null,
	project: TrackerProject | undefined,
) {
	const { rows, ...rest } = useProjectRows(
		workspaceId,
		project,
		fetchSprints,
		project?.sprintsEnabled ?? false,
	);
	return { sprints: rows, ...rest };
}
