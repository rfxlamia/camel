import type { MutableRefObject } from "react";
import { ApiError } from "../../api";
import { refusalMessage } from "../../shared/apiRequest";
import type { ShowToast } from "../../shared/ToastContext";
import {
	updateWorkItem,
	updateWorkItemStatus,
} from "../../shared/workItemMutations";
import type { WorkItem } from "./trackerTypes";

export interface ItemPatchRequest {
	version: number;
	statusId?: number;
	startDate?: string | null;
	endDate?: string | null;
	/** A board card's schedule ends on its due date. */
	dueDate?: string | null;
	projectId?: number | null;
	phaseId?: number | null;
	priorityId?: number | null;
	assigneeIds?: number[];
	labelIds?: number[];
}

export type ItemPatchBuild = (current: WorkItem) => {
	request: ItemPatchRequest;
	optimistic: WorkItem;
	rollback: (latest: WorkItem) => WorkItem;
} | null;

export interface ItemPatchContext {
	/** Workspace active when the change was requested. */
	workspaceId: number | null;
	itemsRef: MutableRefObject<WorkItem[]>;
	recoveryBlockedItemKeysRef: MutableRefObject<Set<string>>;
	updateItems: (updater: (prev: WorkItem[]) => WorkItem[]) => void;
	showToast: ShowToast;
	loadData: () => Promise<boolean>;
}

/**
 * Merges a server list into the current items without losing newer local
 * versions or optimistic values that still have queued writes.
 */
export function mergeIncomingItems(
	current: readonly WorkItem[],
	incoming: readonly WorkItem[],
	protectedItemKeys: ReadonlySet<string>,
	hasPending: (key: string) => boolean,
): WorkItem[] {
	const currentByKey = new Map(
		current.map((item) => [item.key, item] as const),
	);
	return incoming.map((next) => {
		const existing = currentByKey.get(next.key);
		if (!existing) return next;
		return mergeIncomingItem(
			existing,
			next,
			protectedItemKeys.has(next.key),
			hasPending,
		);
	});
}

/**
 * Picks between the local and a server copy of one item. `wasProtected`
 * means the item had a queued write when the server read started.
 */
export function mergeIncomingItem(
	existing: WorkItem,
	next: WorkItem,
	wasProtected: boolean,
	hasPending: (key: string) => boolean,
): WorkItem {
	if (existing.version > next.version) return existing;
	if (wasProtected && existing.version >= next.version) return existing;
	if (existing.version === next.version && hasPending(next.key))
		return existing;
	return next;
}

function isStatusOnlyRequest(request: ItemPatchRequest): boolean {
	return (
		request.statusId !== undefined &&
		Object.keys(request).every((key) => key === "statusId" || key === "version")
	);
}

/**
 * Optimistically applies one item patch, routes it through the work-item
 * mutation layer, and rolls back the touched fields on failure. A version
 * conflict blocks further patches on the item until a reload succeeds.
 */
export async function applyItemPatch(
	ctx: ItemPatchContext,
	itemKey: string,
	build: ItemPatchBuild,
	errorMessage: string,
): Promise<void> {
	const { workspaceId } = ctx;
	if (workspaceId === null) return;
	if (ctx.recoveryBlockedItemKeysRef.current.has(itemKey)) return;
	const current = ctx.itemsRef.current.find((it) => it.key === itemKey);
	if (!current) return;
	const built = build(current);
	if (!built) return;

	const { request, optimistic, rollback } = built;

	ctx.updateItems((prev) =>
		prev.map((it) => (it.key === itemKey ? optimistic : it)),
	);
	try {
		const updated = isStatusOnlyRequest(request)
			? await updateWorkItemStatus(
					workspaceId,
					current,
					request.statusId!,
					request.version,
				)
			: await updateWorkItem(workspaceId, current, request);
		// A refresh may have installed a newer version while this write was in
		// flight; never step an item back to an older one.
		ctx.updateItems((prev) =>
			prev.map((it) =>
				it.key === updated.key && it.version <= updated.version ? updated : it,
			),
		);
	} catch (err) {
		ctx.updateItems((prev) =>
			prev.map((it) => (it.key === itemKey ? rollback(it) : it)),
		);
		if (err instanceof ApiError && err.code === "version_conflict") {
			ctx.recoveryBlockedItemKeysRef.current.add(itemKey);
			ctx.showToast(
				"Someone else updated this item first — refreshed.",
				"warning",
			);
			const refreshed = await ctx.loadData();
			if (!refreshed) {
				ctx.recoveryBlockedItemKeysRef.current.delete(itemKey);
			}
		} else {
			// A 400 carries the server's reason, e.g. a task with dependencies
			// that may not change project.
			const explained =
				err instanceof ApiError &&
				(err.status === 400 ||
					(err.status === 409 && isStatusOnlyRequest(request)));
			ctx.showToast(
				refusalMessage(err) ?? (explained ? err.message : errorMessage),
				"error",
			);
		}
	}
}
