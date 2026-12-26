// #409: how Planning groups and orders a project's Tasks.
import { isCanceled, isCompleted } from "../../shared/trackerRollup";
import type { TrackerSprint, WorkItem } from "./trackerTypes";

/** One group on Planning; the Backlog has no sprint. */
export interface PlanningGroup {
	sprint: TrackerSprint | null;
	items: WorkItem[];
}

/**
 * What Planning calls the open Tasks without a sprint. Elsewhere they are in
 * "No sprint", because a status is called Backlog there.
 */
export const BACKLOG = "Backlog";

export const groupName = (sprint: TrackerSprint | null) =>
	sprint?.name ?? BACKLOG;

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

/** The sprints that have not ended, in list order, and then the Backlog. */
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
