// Client mutation router for unified work items — see docs/pocket/adr/2026-09-board-tracker-dual-table.md (#103).
import { api } from "../api";
import type { MyWorkItem } from "../shared/myWorkTypes";
import type { Card, TrackerItem, WorkItem } from "../types";
import { type FollowedItem, followUpWrite } from "./workItemFollowUp";

/** A board card's schedule ends on its due date, so the patch can carry one. */
type TrackerItemPatch = Parameters<typeof api.updateWorkItem>[2] & {
	dueDate?: string | null;
};

export type MyWorkMutationStatus =
	| "pending"
	| "success"
	| "failure"
	| "unavailable";

export interface MyWorkMutationSnapshot {
	identity: string;
	item: MyWorkItem;
	sequence: number;
	status: MyWorkMutationStatus;
	error?: unknown;
}

type MyWorkMutationListener = () => void;
type MyWorkMutationIdentity = Pick<
	MyWorkItem,
	"workspaceId" | "source" | "key"
>;

const myWorkMutationSnapshots = new Map<string, MyWorkMutationSnapshot>();
const myWorkMutationListeners = new Set<MyWorkMutationListener>();
let myWorkMutationSequence = 0;

export function myWorkMutationIdentity(item: MyWorkMutationIdentity): string {
	return `${item.workspaceId}:${item.source}:${item.key}`;
}

function notifyMyWorkMutationListeners(): void {
	for (const listener of myWorkMutationListeners) {
		try {
			listener();
		} catch {
			// A subscriber must not prevent other My Work surfaces from reconciling.
		}
	}
}

export function subscribeToMyWorkMutations(
	listener: MyWorkMutationListener,
): () => void {
	myWorkMutationListeners.add(listener);
	return () => myWorkMutationListeners.delete(listener);
}

export function getMyWorkMutationRevision(): number {
	return myWorkMutationSequence;
}

export function getMyWorkMutationSnapshot(
	identity: string | MyWorkMutationIdentity,
): MyWorkMutationSnapshot | undefined {
	const key =
		typeof identity === "string" ? identity : myWorkMutationIdentity(identity);
	return myWorkMutationSnapshots.get(key);
}

export function beginMyWorkMutation(item: MyWorkItem): number {
	const identity = myWorkMutationIdentity(item);
	const sequence = ++myWorkMutationSequence;
	myWorkMutationSnapshots.set(identity, {
		identity,
		item,
		sequence,
		status: "pending",
	});
	notifyMyWorkMutationListeners();
	return sequence;
}

export function settleMyWorkMutation(
	item: MyWorkItem,
	sequence: number,
	status: Exclude<MyWorkMutationStatus, "pending">,
	result: MyWorkItem = item,
	error?: unknown,
): boolean {
	const identity = myWorkMutationIdentity(item);
	const current = myWorkMutationSnapshots.get(identity);
	if (!current || current.sequence !== sequence) return false;
	myWorkMutationSnapshots.set(identity, {
		identity,
		item: result,
		sequence,
		status,
		...(error === undefined ? {} : { error }),
	});
	notifyMyWorkMutationListeners();
	return true;
}

/** Clear a settled overlay after a newer authoritative read supersedes it. */
export function reconcileMyWorkMutationSnapshot(identity: string): boolean {
	if (!myWorkMutationSnapshots.delete(identity)) return false;
	notifyMyWorkMutationListeners();
	return true;
}

/** Test-only reset for the process-local mutation reconciliation state. */
export function resetMyWorkMutationsForTests(): void {
	myWorkMutationSnapshots.clear();
	myWorkMutationSequence = 0;
	notifyMyWorkMutationListeners();
}

/** Keep a Mark done response tied to the source-aware item identity. */
export function mergeMyWorkMutationResult(
	item: MyWorkItem,
	result: MyWorkItem | null | undefined,
): MyWorkItem {
	if (!result || typeof result !== "object") return item;
	return {
		...item,
		...result,
		source: item.source,
		workspaceId: item.workspaceId,
		identity: {
			...item.identity,
			workspaceId: item.workspaceId,
			source: item.source,
			key: item.key,
		},
	};
}

/** Execute the source-aware My Work Mark done command with the item's version. */
export async function markWorkItemDone(
	workspaceId: number,
	item: MyWorkItem,
	version = item.version,
): Promise<MyWorkItem> {
	const updated = await api.markMyWorkDone(
		workspaceId,
		item.source,
		item.key,
		version,
	);
	const result = mergeMyWorkMutationResult(item, updated);
	followUpWorkItem(workspaceId, item, result);
	return result;
}

export async function updateWorkItem(
	workspaceId: number,
	item: WorkItem,
	patch: TrackerItemPatch,
): Promise<WorkItem> {
	const { dueDate, ...fields } = patch;
	if (dueDate !== undefined) fields.endDate = dueDate;
	const updated = await api.updateWorkItem(workspaceId, item.key, fields);
	const result: WorkItem = { ...item, ...updated };
	followUpWorkItem(workspaceId, item, result);
	return result;
}

export async function updateWorkItemStatus(
	workspaceId: number,
	item: WorkItem,
	statusId: number,
	version: number,
): Promise<WorkItem> {
	const updated = await api.updateWorkItem(workspaceId, item.key, {
		statusId,
		version,
	});
	const result: WorkItem = {
		...item,
		...updated,
		source: item.source,
	};
	followUpWorkItem(workspaceId, item, result);
	return result;
}

/**
 * What the member hears after a completion, cancel or deletion (`after` null)
 * that is already stored: unchecked checklist items, and the offer to complete
 * the Task whose last open Subtask this was (#476).
 */
export function followUpWorkItem(
	workspaceId: number,
	before: FollowedItem | undefined,
	after: FollowedItem | null,
): void {
	if (!before) return;
	void followUpWrite(workspaceId, before, after, (task, statusId) =>
		updateWorkItemStatus(workspaceId, task, statusId, task.version),
	);
}

/** Adds a Subtask to a Task (#476). It starts in the first Backlog column. */
export function createSubtask(
	workspaceId: number,
	parentKey: string,
	title: string,
): Promise<WorkItem> {
	return api.createSubtask(workspaceId, parentKey, { title });
}

type ReorderBody = Parameters<typeof api.reorderWorkItem>[2];

export async function reorderWorkItem(
	workspaceId: number,
	item: WorkItem,
	body: ReorderBody,
): Promise<WorkItem> {
	const updated = await api.reorderWorkItem(workspaceId, item.key, body);
	return { ...item, ...updated, source: item.source };
}

type TaskSprintMove = Parameters<typeof api.moveTaskInSprint>[2];

/** Puts a Task into a sprint or "No sprint", or orders it there (#409). */
export async function moveTaskInSprint(
	workspaceId: number,
	item: WorkItem,
	move: TaskSprintMove,
): Promise<WorkItem> {
	const updated = await api.moveTaskInSprint(workspaceId, item.key, move);
	return { ...item, ...updated, source: item.source };
}

/** Puts a card that was just created into a sprint, after its last Task. */
export async function putCardInSprint(
	workspaceId: number,
	{ key, version }: Pick<Card, "key" | "version">,
	sprintId: number,
): Promise<void> {
	if (!key) return;
	await api.moveTaskInSprint(workspaceId, key, {
		version,
		sprintId,
		fromSprintId: null,
	});
}

/** Time estimates of a Task or Subtask (#410). */
export const saveEstimatePart: typeof api.saveEstimatePart = (...args) =>
	api.saveEstimatePart(...args);
export const divideItemEstimate: typeof api.divideItemEstimate = (...args) =>
	api.divideItemEstimate(...args);
export const switchEstimateSource: typeof api.switchEstimateSource = (
	...args
) => api.switchEstimateSource(...args);

export function isBoardWorkItem(
	item: TrackerItem | WorkItem,
): item is WorkItem {
	return "source" in item && item.source === "board";
}
