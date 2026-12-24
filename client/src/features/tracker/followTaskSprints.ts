import type { WorkItem } from "./trackerTypes";

/**
 * Gives each Subtask the sprint of its Task, when the Task is listed too
 * (#409). A change of the Task updates only the Task's own row, so the sprint
 * that its Subtasks were loaded with may be an old one.
 */
export function followTaskSprints(items: WorkItem[]): WorkItem[] {
	const sprints = new Map(
		items.map((item) => [item.id, item.sprintId ?? null] as const),
	);
	return items.map((item) => {
		const sprintId = item.parent ? sprints.get(item.parent.id) : undefined;
		return sprintId === undefined || sprintId === (item.sprintId ?? null)
			? item
			: { ...item, sprintId };
	});
}
