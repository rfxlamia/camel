import { api } from "../api";
import type { WorkItem } from "../types";
import { refusalMessage } from "./apiRequest";

import { sortStatusesByPosition } from "./trackerUtils";
import { askWorkItemPrompt, toastWorkItem } from "./workItemPrompts";

/** What a Board card, a List row and a My Work row have in common. */
export type FollowedItem = {
	key?: string | null;
	status?: { category?: string | null } | null;
	statusCategory?: string | null;
	checklist?: { done: number; total: number };
	parent?: WorkItem["parent"];
	subtasks?: WorkItem["subtasks"];
};

type CompleteTask = (task: WorkItem, statusId: number) => Promise<unknown>;

const completionListeners = new Set<() => void>();
/**
 * Tasks with an offer on screen or on its way. `again` is set when another
 * Subtask closed since the Task was asked for, so that answer may be too old.
 */
const offered = new Map<string, { again: boolean }>();

/** For pages that do not follow live events. */
export function subscribeToOfferedCompletions(
	listener: () => void,
): () => void {
	completionListeners.add(listener);
	return () => completionListeners.delete(listener);
}

function categoryOf(item: FollowedItem): string | null {
	return item.status?.category ?? item.statusCategory ?? null;
}

export function isOpenItem(item: FollowedItem): boolean {
	const category = categoryOf(item);
	return category !== "completed" && category !== "canceled";
}

/** One warning for the items that were just completed, or undefined. */
export function checklistWarningText(
	completed: readonly FollowedItem[],
): string | undefined {
	const withRest = completed.filter(
		({ checklist }) => checklist && checklist.total > checklist.done,
	);
	const left = withRest.reduce(
		(sum, { checklist }) =>
			checklist ? sum + checklist.total - checklist.done : sum,
		0,
	);
	if (left === 0) return undefined;
	const subject =
		withRest.length === 1
			? `${withRest[0].key ?? "This task"} is`
			: `${withRest.length} tasks are`;
	return `${subject} done with ${left} unchecked checklist ${left === 1 ? "item" : "items"}.`;
}

function checklistWarning(
	before: FollowedItem,
	after: FollowedItem | null,
): string | undefined {
	const completed =
		after &&
		categoryOf(after) === "completed" &&
		categoryOf(before) !== "completed";
	return completed ? checklistWarningText([after]) : undefined;
}

/** The Task, when it is open and none of its Subtasks is. */
async function readyTask(
	workspaceId: number,
	key: string,
): Promise<WorkItem | null> {
	const task = await api.getWorkItem(workspaceId, key);
	const { done, total } = task.subtasks ?? { done: 0, total: 0 };
	return isOpenItem(task) && done >= total ? task : null;
}

async function completeOffered(
	workspaceId: number,
	key: string,
	complete: CompleteTask,
): Promise<void> {
	try {
		// The question may have been open for a while.
		const [task, statuses] = await Promise.all([
			readyTask(workspaceId, key),
			api.listTrackerVocabularies(workspaceId, "status"),
		]);
		const done =
			statuses.find(({ slot }) => slot === "done") ??
			sortStatusesByPosition(statuses).find(
				({ category }) => category === "completed",
			);
		if (!task || !done) {
			toastWorkItem(
				`${key} changed in the meantime, so it was not completed.`,
				"warning",
			);
			return;
		}
		await complete(task, done.id);
	} catch (err) {
		toastWorkItem(
			refusalMessage(err) ?? `Couldn't complete ${key}. Open it and try again.`,
			"error",
		);
		return;
	}
	for (const listener of completionListeners) listener();
}

/** Returns whether the member saw the offer. */
async function offerToComplete(
	workspaceId: number,
	key: string,
	warning: string | undefined,
	complete: CompleteTask,
): Promise<boolean> {
	const id = `${workspaceId}:${key}`;
	const running = offered.get(id);
	if (running) {
		running.again = true;
		return false;
	}
	const offer = { again: false };
	offered.set(id, offer);
	try {
		let task: WorkItem | null;
		do {
			offer.again = false;
			// Without the Task there is no offer; the write itself went through.
			task = await readyTask(workspaceId, key).catch(() => null);
		} while (!task && offer.again);
		if (!task) return false;
		const yes = await askWorkItemPrompt({
			kind: "complete",
			task: { key: task.key, title: task.title },
			warning,
		});
		if (yes) await completeOffered(workspaceId, key, complete);
		return yes !== null;
	} finally {
		offered.delete(id);
	}
}

/** See `followUpWorkItem`. Never fails: the write is already stored. */
export async function followUpWrite(
	workspaceId: number,
	before: FollowedItem,
	after: FollowedItem | null,
	complete: CompleteTask,
): Promise<void> {
	const warning = checklistWarning(before, after);
	const closedSubtask =
		before.parent && isOpenItem(before) && (!after || !isOpenItem(after));
	const asked =
		closedSubtask && before.parent
			? await offerToComplete(workspaceId, before.parent.key, warning, complete)
			: false;
	if (warning && !asked) toastWorkItem(warning, "warning");
}
