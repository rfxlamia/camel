import type { MutableRefObject } from "react";
import { ApiError, api } from "../../api";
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
	/** Refuses a row that a later read already brought. */
	mayInstall: (existing: WorkItem, next: WorkItem) => boolean = () => true,
): WorkItem[] {
	const currentByKey = new Map(
		current.map((item) => [item.key, item] as const),
	);
	return incoming.map((next) => {
		const existing = currentByKey.get(next.key);
		if (!existing) return next;
		if (!mayInstall(existing, next)) return existing;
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
	// A pending write keeps the row, but its estimate is only ever read (#410).
	if (
		existing.version === next.version &&
		(wasProtected || hasPending(next.key))
	)
		return existing.estimate === next.estimate
			? existing
			: { ...existing, estimate: next.estimate };
	return next;
}

/**
 * The row after a write's reply, or null when the row is newer. The reply may
 * carry an older estimate than a read that already showed the write.
 */
export function mergeWritten(
	existing: WorkItem,
	written: WorkItem,
): WorkItem | null {
	if (existing.version > written.version) return null;
	return existing.version === written.version
		? { ...written, estimate: existing.estimate }
		: written;
}

function isStatusOnlyRequest(request: ItemPatchRequest): boolean {
	return (
		request.statusId !== undefined &&
		Object.keys(request).every((key) => key === "statusId" || key === "version")
	);
}

/**
 * Shows the server's copy after a refusal. The change may have waited for the
 * member's answer (#476, #478), and until it settles a list load leaves the row
 * alone, also when only a Subtask or a sprint changed, which keeps the version.
 */
async function showStored(
	ctx: ItemPatchContext,
	workspaceId: number,
	itemKey: string,
): Promise<void> {
	try {
		const stored = await api.getWorkItem(workspaceId, itemKey);
		ctx.updateItems((prev) =>
			prev.map((it) =>
				it.key === itemKey && it.version <= stored.version ? stored : it,
			),
		);
	} catch {
		// The next list load brings it.
	}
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
	onSaved?: (before: WorkItem, after: WorkItem) => void,
): Promise<void> {
	const { workspaceId } = ctx;
	if (workspaceId === null) return;
	if (ctx.recoveryBlockedItemKeysRef.current.has(itemKey)) return;
	const current = ctx.itemsRef.current.find((it) => it.key === itemKey);
	if (!current) return;
	const built = build(current);
	if (!built) return;

	const { request, optimistic, rollback } = built;
	const deadline =
		current.source === "board" ? request.dueDate : request.endDate;
	const pending =
		deadline === undefined
			? optimistic
			: { ...optimistic, dueDate: deadline, endDate: deadline };

	ctx.updateItems((prev) =>
		prev.map((it) => (it.key === itemKey ? pending : it)),
	);
	let updated: WorkItem;
	try {
		updated = isStatusOnlyRequest(request)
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
				it.key === updated.key ? (mergeWritten(it, updated) ?? it) : it,
			),
		);
	} catch (err) {
		ctx.updateItems((prev) =>
			prev.map((it) => {
				if (it.key !== itemKey) return it;
				const restored = rollback(it);
				return deadline === undefined
					? restored
					: { ...restored, dueDate: current.dueDate, endDate: current.endDate };
			}),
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
			// A 400 carries the server's reason, e.g. an Epic of another project.
			const explained =
				err instanceof ApiError &&
				(err.status === 400 ||
					(err.status === 409 && isStatusOnlyRequest(request)));
			ctx.showToast(
				refusalMessage(err) ?? (explained ? err.message : errorMessage),
				"error",
			);
			if (err instanceof ApiError && err.status < 500)
				await showStored(ctx, workspaceId, itemKey);
		}
		return;
	}
	onSaved?.(current, updated);
}
