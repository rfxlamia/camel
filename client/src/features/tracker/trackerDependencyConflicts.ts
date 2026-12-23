import { formatDueDate } from "../../shared/boardViewUtils";
import { isCanceled, isCompleted } from "../../shared/trackerRollup";
import { itemDates } from "./trackerTimelineModel";
import type { TrackerDependency, WorkItem } from "./trackerTypes";

/** A link whose successor starts before the predecessor is over. */
export interface DependencyConflict {
	predecessor: WorkItem;
	successor: WorkItem;
}

const isClosed = (item: WorkItem) => isCompleted(item) || isCanceled(item);

/**
 * The links whose dates contradict them: the successor starts on or before
 * the predecessor's last day. Undated and closed tasks never conflict.
 */
export function findConflicts(
	items: Iterable<WorkItem>,
	links: TrackerDependency[],
): DependencyConflict[] {
	const byId = new Map(Array.from(items, (item) => [item.id, item]));
	return links.flatMap(({ predecessorId, successorId }) => {
		const predecessor = byId.get(predecessorId);
		const successor = byId.get(successorId);
		if (!predecessor || !successor) return [];
		if (isClosed(predecessor) || isClosed(successor)) return [];
		const before = itemDates(predecessor);
		const after = itemDates(successor);
		if (!before || !after || after.start > before.end) return [];
		return [{ predecessor, successor }];
	});
}

const named = (item: WorkItem) => `${item.key} ${item.title}`;

/** What is wrong with a successor's start, naming the tasks it waits for. */
export function conflictText(predecessors: WorkItem[]): string {
	const names = predecessors.map(named);
	const last = names.pop();
	return names.length === 0
		? `Starts on or before the day ${last} ends`
		: `Starts on or before the day ${names.join(", ")} and ${last} end`;
}

/** For joining a conflict text to words before it. */
export const lowerFirst = (text: string) =>
	text.charAt(0).toLowerCase() + text.slice(1);

/** One link's conflict with both dates, for the tasks' own pages. */
export function linkConflictText(
	predecessor: WorkItem,
	successor: WorkItem,
): string {
	const start = itemDates(successor)?.start;
	const end = itemDates(predecessor)?.end;
	if (!start || !end) return "Dates conflict.";
	return `Dates conflict: ${successor.key} starts ${formatDueDate(start)}, ${predecessor.key} ends ${formatDueDate(end)}.`;
}

/** Each conflicting successor's text, by item id. */
export function conflictTextBySuccessor(
	conflicts: DependencyConflict[],
): Map<number, string> {
	const waits = new Map<number, WorkItem[]>();
	for (const { predecessor, successor } of conflicts) {
		const list = waits.get(successor.id) ?? [];
		list.push(predecessor);
		waits.set(successor.id, list);
	}
	return new Map([...waits].map(([id, list]) => [id, conflictText(list)]));
}
