import { useMemo } from "react";
import { newTaskEpicId } from "./epicState";
import {
	type IdFilter,
	matchesId,
	narrowTasks,
	type ProjectTasks,
	parseIdFilter,
	useUrlParams,
} from "./projectFilter";
import type { TrackerEpic } from "./trackerTypes";
import type { ProjectEpics } from "./useProjectEpics";

/** One Epic's id, or the Tasks that have none. */
export type EpicFilter = IdFilter;
export type ListGrouping = "phase" | "epic" | "none";

/** True when a Task passes the filter; a missing filter passes all. */
export const matchesEpic = (
	task: { epicId?: number | null },
	filter: EpicFilter | null | undefined,
) => matchesId(task.epicId, filter);

/**
 * The project page's Epic filter and the List's grouping, kept in the URL so
 * they outlive a view change and a reload, and the Tasks the filter shows.
 */
export function useProjectEpicFilter(
	{ epics, loaded }: ProjectEpics,
	{ items, itemsByPhase }: ProjectTasks,
) {
	const [searchParams, setParams] = useUrlParams();
	const group = searchParams.get("group");
	const asked = parseIdFilter(searchParams.get("epic"));
	const epic: TrackerEpic | undefined = epics.find(({ id }) => id === asked);
	// An Epic that is gone filters nothing; until the list is here, trust the id.
	const filter = typeof asked === "number" && loaded && !epic ? null : asked;

	const shown = useMemo(() => {
		const tasks = { items, itemsByPhase };
		return filter === null
			? tasks
			: narrowTasks(tasks, (item) => matchesEpic(item, filter));
	}, [filter, items, itemsByPhase]);

	return {
		filter,
		/** The Epic filtered by, once it is loaded. */
		epic,
		newTaskEpicId: newTaskEpicId(filter, epics),
		setFilter: (next: EpicFilter | null) =>
			setParams({ epic: next === null ? null : String(next) }),
		grouping: (group === "epic" || group === "none"
			? group
			: "phase") as ListGrouping,
		setGrouping: (next: ListGrouping | "sprint") =>
			setParams({
				view: next === "sprint" ? "planning" : "list",
				group: next === "epic" || next === "none" ? next : null,
			}),
		...shown,
	};
}

export type ProjectEpicFilter = ReturnType<typeof useProjectEpicFilter>;
