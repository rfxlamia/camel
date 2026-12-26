import { useMemo } from "react";
import { useWorkspace } from "../../shared/WorkspaceContext";
import { newTaskEpicId } from "./epicState";
import {
	type IdFilter,
	matchesId,
	parseIdFilters,
	useUrlParams,
} from "./projectFilter";
import type { ProjectEpics } from "./useProjectEpics";

const RECENT = 5;

function readRecent(key: string): number[] {
	try {
		const ids: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
		return Array.isArray(ids) ? ids.filter(Number.isInteger) : [];
	} catch {
		return [];
	}
}

/**
 * Planning's filter (#602). Its Epics add up and live in the URL as a list,
 * which the single-choice filter of the other views reads as "all tasks".
 */
export function usePlanningFilter(
	projectId: number,
	{ epics, loaded }: Pick<ProjectEpics, "epics" | "loaded">,
) {
	const { user, activeWorkspaceId } = useWorkspace();
	const recentKey = `recentEpics:${user.id}:${activeWorkspaceId}:${projectId}`;
	const [searchParams, setParams] = useUrlParams();
	const param = searchParams.get("epic");
	// An Epic that is gone filters nothing; until the list is here, trust the id.
	const chosen = useMemo(
		() =>
			parseIdFilters(param).filter(
				(value) =>
					value === "none" || !loaded || epics.some(({ id }) => id === value),
			),
		[param, loaded, epics],
	);
	const only = chosen.length === 1 ? chosen[0] : null;

	/** Puts the Epic first in the picker's Recent, the next time it opens. */
	const remember = (id: number) => {
		const ids = [id, ...readRecent(recentKey).filter((other) => other !== id)];
		try {
			localStorage.setItem(recentKey, JSON.stringify(ids.slice(0, RECENT)));
		} catch {
			// Storage unavailable: Recent is simply left out.
		}
	};

	return {
		chosen,
		active: chosen.length > 0,
		shows: (task: { epicId?: number | null }) =>
			chosen.length === 0 ||
			chosen.some((value) => matchesId(task.epicId, value)),
		toggle: (value: IdFilter) => {
			const adds = !chosen.includes(value);
			if (adds && value !== "none") remember(value);
			const next = adds
				? [...chosen, value]
				: chosen.filter((other) => other !== value);
			setParams({ epic: next.join(",") || null });
		},
		clear: () => setParams({ epic: null }),
		showOnly: (id: number) =>
			setParams({ epic: String(id), status: null, assignee: null }),
		/** With several values nobody can tell which Epic is meant. */
		newTaskEpicId: newTaskEpicId(epics.find(({ id }) => id === only)),
		recent: () => readRecent(recentKey),
		remember,
	};
}

export type PlanningFilter = ReturnType<typeof usePlanningFilter>;
