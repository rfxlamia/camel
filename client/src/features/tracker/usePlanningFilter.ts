import { useMemo } from "react";
import { useWorkspace } from "../../shared/WorkspaceContext";
import { newTaskEpicId } from "./epicState";
import {
	type IdFilter,
	matchesId,
	parseIdFilters,
	useUrlParams,
} from "./projectFilter";
import type { TrackerVocabulary, WorkItem } from "./trackerTypes";
import type { PlanningPeople } from "./usePlanningPeople";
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

const toggled = (chosen: IdFilter[], value: IdFilter) =>
	(chosen.includes(value)
		? chosen.filter((other) => other !== value)
		: [...chosen, value]
	).join(",") || null;

/**
 * Planning's filter (#602). The values of one field add up; the fields narrow
 * each other. All live in the URL as lists, which the single-choice Epic filter
 * of the other views reads as "all tasks".
 */
export function usePlanningFilter(
	projectId: number,
	{ epics, loaded }: Pick<ProjectEpics, "epics" | "loaded">,
	known: { statuses: TrackerVocabulary[]; people: PlanningPeople },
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
	const statuses = parseIdFilters(searchParams.get("status")).filter(
		(value) =>
			value !== "none" &&
			(known.statuses.length === 0 ||
				known.statuses.some(({ id }) => id === value)),
	);
	const { people } = known;
	const assignees = parseIdFilters(searchParams.get("assignee")).filter(
		(value) =>
			value === "none" ||
			!people.loaded ||
			people.people.some(({ id }) => id === value),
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
		/** The Epics. */
		chosen,
		statuses,
		assignees,
		/** Whether any field narrows the Tasks. */
		active: chosen.length + statuses.length + assignees.length > 0,
		shows: (task: Pick<WorkItem, "epicId" | "status" | "assignees">) =>
			(chosen.length === 0 ||
				chosen.some((value) => matchesId(task.epicId, value))) &&
			(statuses.length === 0 || statuses.includes(task.status.id)) &&
			(assignees.length === 0 ||
				(task.assignees.length === 0
					? assignees.includes("none")
					: task.assignees.some(({ id }) => assignees.includes(id)))),
		toggle: (value: IdFilter) => {
			if (value !== "none" && !chosen.includes(value)) remember(value);
			setParams({ epic: toggled(chosen, value) });
		},
		toggleStatus: (id: number) => setParams({ status: toggled(statuses, id) }),
		toggleAssignee: (value: IdFilter) =>
			setParams({ assignee: toggled(assignees, value) }),
		/** Only the Epics. */
		clear: () => setParams({ epic: null }),
		/** Only the statuses and people. */
		clearDetails: () => setParams({ status: null, assignee: null }),
		clearAll: () => setParams({ epic: null, status: null, assignee: null }),
		showOnly: (id: number) =>
			setParams({ epic: String(id), status: null, assignee: null }),
		/** With several values nobody can tell which Epic is meant. */
		newTaskEpicId: newTaskEpicId(only, epics),
		recent: () => readRecent(recentKey),
		remember,
	};
}

export type PlanningFilter = ReturnType<typeof usePlanningFilter>;
