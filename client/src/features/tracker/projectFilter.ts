import { useSearchParams } from "react-router";
import type { WorkItem } from "./trackerTypes";

/** One id, or the Tasks that have none. */
export type IdFilter = number | "none";

export function parseIdFilter(param: string | null): IdFilter | null {
	if (param === "none") return "none";
	return param !== null && /^[1-9]\d*$/.test(param) ? Number(param) : null;
}

/** The valid values of a comma-separated list, each once. */
export const parseIdFilters = (param: string | null): IdFilter[] => [
	...new Set(
		(param ?? "")
			.split(",")
			.map(parseIdFilter)
			.filter((value) => value !== null),
	),
];

/** True when an id passes the filter; a missing filter passes all. */
export const matchesId = (
	id: number | null | undefined,
	filter: IdFilter | null | undefined,
) => filter == null || (id ?? null) === (filter === "none" ? null : filter);

export interface ProjectTasks {
	items: WorkItem[];
	itemsByPhase: Map<number | null, WorkItem[]>;
}

export const narrowTasks = (
	{ items, itemsByPhase }: ProjectTasks,
	keep: (item: WorkItem) => boolean,
): ProjectTasks => ({
	items: items.filter(keep),
	itemsByPhase: new Map(
		[...itemsByPhase].map(([id, list]) => [id, list.filter(keep)]),
	),
});

/**
 * The page's URL, where its filters live. Set all that change in one call: a
 * second call in the same event would undo the first.
 */
export function useUrlParams() {
	const [searchParams, setSearchParams] = useSearchParams();
	const setParams = (changes: Record<string, string | null>) =>
		setSearchParams(
			(prev) => {
				const params = new URLSearchParams(prev);
				for (const [name, value] of Object.entries(changes)) {
					if (value === null) params.delete(name);
					else params.set(name, value);
				}
				return params;
			},
			{ replace: true },
		);
	return [searchParams, setParams] as const;
}
