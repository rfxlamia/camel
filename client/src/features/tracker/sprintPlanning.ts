// #409: how Planning groups and orders a project's Tasks.
import { isCanceled, isCompleted } from "../../shared/trackerRollup";
import type { TrackerSprint, WorkItem } from "./trackerTypes";

/** One group on Planning; "No sprint" has no sprint. */
export interface PlanningGroup {
	sprint: TrackerSprint | null;
	items: WorkItem[];
}

export const groupName = (sprint: TrackerSprint | null) =>
	sprint?.name ?? "No sprint";

/** Completed or canceled: it may not join a sprint. */
export const isClosedTask = (item: WorkItem) =>
	isCompleted(item) || isCanceled(item);

/** A project's Tasks in a sprint, or its open ones without a sprint, in order. */
export function planningItems(
	items: WorkItem[],
	projectId: number,
	sprintId: number | null,
): WorkItem[] {
	return items
		.filter(
			(item) =>
				item.projectId === projectId &&
				!item.parent &&
				(item.sprintId ?? null) === sprintId &&
				(sprintId !== null || !isClosedTask(item)),
		)
		.sort(
			(a, b) =>
				(a.sprintPosition ?? Number.MAX_VALUE) -
					(b.sprintPosition ?? Number.MAX_VALUE) || a.id - b.id,
		);
}

/** The sprints that have not ended, in list order, and then "No sprint". */
export function planningGroups(
	items: WorkItem[],
	projectId: number,
	openSprints: TrackerSprint[],
): PlanningGroup[] {
	return [...openSprints, null].map((sprint) => ({
		sprint,
		items: planningItems(items, projectId, sprint?.id ?? null),
	}));
}

export function openSprints(sprints: TrackerSprint[]) {
	return [
		...sprints.filter((sprint) => sprint.state === "running"),
		...sprints.filter((sprint) => sprint.state === "planned"),
	];
}
