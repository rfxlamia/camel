import { useCallback, useMemo } from "react";
import { api } from "../../api";
import type { BaselineSummary } from "./trackerBaselineApi";
import type { TrackerProject } from "./trackerTypes";
import { useProjectRows } from "./useProjectRows";

/** A baseline never changes, so every one stays at version 0. */
const toRow = (baseline: BaselineSummary, projectId: number) => ({
	...baseline,
	projectId,
	version: 0,
});

const fetchBaselines = async (workspaceId: number, projectId: number) =>
	(await api.listTrackerBaselines(workspaceId, projectId)).baselines.map(
		(baseline) => toRow(baseline, projectId),
	);

/** The saved baselines of one project, newest first. */
export function useProjectBaselines(
	workspaceId: number,
	project: TrackerProject,
) {
	const { rows, loaded, failed, change } = useProjectRows(
		workspaceId,
		project,
		fetchBaselines,
	);
	const save = useCallback(
		(name: string) =>
			change(async () =>
				toRow(
					await api.saveTrackerBaseline(workspaceId, project.id, name),
					project.id,
				),
			),
		[change, workspaceId, project.id],
	);
	const baselines = useMemo(
		() => [...rows].sort((a, b) => b.id - a.id),
		[rows],
	);
	return { baselines, loaded, failed, save };
}
