import { useMemo } from "react";
import {
	type IdFilter,
	matchesId,
	narrowTasks,
	type ProjectTasks,
	parseIdFilter,
	useUrlParams,
} from "./projectFilter";
import type { TrackerProject } from "./trackerTypes";
import type { useProjectSprints } from "./useProjectSprints";

/** One sprint's id, or the Tasks that are in none. */
export type SprintFilter = IdFilter;

/** True when a Task passes the filter; a missing filter passes all. */
export const matchesSprint = (
	task: { sprintId?: number | null },
	filter: SprintFilter | null | undefined,
) => matchesId(task.sprintId, filter);

/**
 * The project page's sprint filter (#409), kept in the URL like the Epic
 * filter, and the Tasks it shows. It exists only while sprint planning is on.
 */
export function useProjectSprintFilter(
	project: TrackerProject | undefined,
	{
		sprints,
		loaded,
	}: Pick<ReturnType<typeof useProjectSprints>, "sprints" | "loaded">,
	{ items, itemsByPhase }: ProjectTasks,
) {
	const [searchParams, setParams] = useUrlParams();
	const enabled = project?.sprintsEnabled ?? false;
	const open = sprints.filter(({ state }) => state !== "ended");
	const asked = enabled ? parseIdFilter(searchParams.get("sprint")) : null;
	const sprint = open.find(({ id }) => id === asked);
	// Ended or gone, it filters nothing; until the list is here, trust the id.
	const filter = typeof asked === "number" && loaded && !sprint ? null : asked;

	const shown = useMemo(() => {
		const tasks = { items, itemsByPhase };
		return filter === null
			? tasks
			: narrowTasks(tasks, (item) => matchesSprint(item, filter));
	}, [filter, items, itemsByPhase]);

	return {
		enabled,
		/** The running and planned sprints, to choose from. */
		sprints: open,
		filter,
		/** The sprint shown, for new Tasks; its name may not be loaded yet. */
		sprint:
			typeof filter === "number"
				? { id: filter, name: sprint?.name ?? "the selected sprint" }
				: undefined,
		setFilter: (next: SprintFilter | null) =>
			setParams({ sprint: next === null ? null : String(next) }),
		/** Takes this filter and the Epic filter off. */
		clearAll: () => setParams({ sprint: null, epic: null }),
		...shown,
	};
}

export type ProjectSprintFilter = ReturnType<typeof useProjectSprintFilter>;
