import { useMemo } from "react";
import { useSearchParams } from "react-router";
import type { TrackerEpic, WorkItem } from "./trackerTypes";
import type { ProjectEpics } from "./useProjectEpics";

/** One Epic's id, or the Tasks that have none. */
export type EpicFilter = number | "none";
export type ListGrouping = "phase" | "epic";

function parseFilter(param: string | null): EpicFilter | null {
	if (param === "none") return "none";
	return param !== null && /^[1-9]\d*$/.test(param) ? Number(param) : null;
}

/** True when a Task passes the filter; a missing filter passes all. */
export function matchesEpic(
	task: { epicId?: number | null },
	filter: EpicFilter | null | undefined,
) {
	if (filter == null) return true;
	return (task.epicId ?? null) === (filter === "none" ? null : filter);
}

/**
 * The project page's Epic filter and the List's grouping, kept in the URL so
 * they outlive a view change and a reload, and the Tasks the filter shows.
 */
export function useProjectEpicFilter(
	{ epics, loaded }: ProjectEpics,
	items: WorkItem[],
	itemsByPhase: Map<number | null, WorkItem[]>,
) {
	const [searchParams, setSearchParams] = useSearchParams();
	const asked = parseFilter(searchParams.get("epic"));
	const epic: TrackerEpic | undefined = epics.find(({ id }) => id === asked);
	// An Epic that is gone filters nothing; until the list is here, trust the id.
	const filter = typeof asked === "number" && loaded && !epic ? null : asked;

	const setParam = (name: string, value: string | null) =>
		setSearchParams(
			(prev) => {
				const params = new URLSearchParams(prev);
				if (value === null) params.delete(name);
				else params.set(name, value);
				return params;
			},
			{ replace: true },
		);

	const shown = useMemo(() => {
		if (filter === null) return { items, itemsByPhase };
		const keep = (item: WorkItem) => matchesEpic(item, filter);
		return {
			items: items.filter(keep),
			itemsByPhase: new Map(
				[...itemsByPhase].map(([id, list]) => [id, list.filter(keep)]),
			),
		};
	}, [filter, items, itemsByPhase]);

	return {
		filter,
		/** The Epic filtered by, once it is loaded. */
		epic,
		setFilter: (next: EpicFilter | null) =>
			setParam("epic", next === null ? null : String(next)),
		grouping: (searchParams.get("group") === "epic"
			? "epic"
			: "phase") as ListGrouping,
		setGrouping: (next: ListGrouping) =>
			setParam("group", next === "epic" ? "epic" : null),
		...shown,
	};
}

export type ProjectEpicFilter = ReturnType<typeof useProjectEpicFilter>;
