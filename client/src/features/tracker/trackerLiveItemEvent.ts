import type { MutableRefObject } from "react";
import { mergeIncomingItem } from "./trackerItemPatch";
import type { WorkItem } from "./trackerTypes";

export type LiveItemEvent = {
	type: string;
	payload?: unknown;
	trackerItemId?: number;
	cardId?: number;
};

export type LiveItemAction =
	| { kind: "patch"; key: string }
	| { kind: "remove"; key: string }
	| { kind: "reload" }
	| { kind: "ignore" };

/** Concurrent single-item fetches before a burst falls back to one reload. */
export const MAX_LIVE_ITEM_FETCHES = 5;

/**
 * Events that change one item, patched in place when the key resolves. The
 * server flags a reorder that respaced siblings with `payload.rebalanced`.
 */
const PATCH_EVENTS = new Set([
	"card.updated",
	"card.moved",
	"card.reordered",
	"tracker.updated",
]);

/** Events that always reload: new rows, structural changes, lost assignees. */
const RELOAD_EVENTS = new Set([
	"card.created",
	"tracker.created",
	"tracker.project.created",
	"tracker.project.updated",
	"tracker.project.deleted",
	"tracker.project.archived",
	"tracker.project.unarchived",
	"tracker.project.restored",
	"tracker.phase.created",
	"tracker.phase.updated",
	"tracker.phase.deleted",
	"membership.removed",
]);

/** True when the server respaced sibling positions along with this item. */
function isRebalanced(event: LiveItemEvent): boolean {
	return (
		(event.payload as { rebalanced?: unknown } | undefined)?.rebalanced === true
	);
}

function payloadKey(event: LiveItemEvent): string | undefined {
	const key = (event.payload as { key?: unknown } | undefined)?.key;
	return typeof key === "string" && key ? key : undefined;
}

/** The listed item an event names, by payload key or tracker item id. */
function resolveKey(
	event: LiveItemEvent,
	items: readonly WorkItem[],
): string | undefined {
	const key = payloadKey(event);
	if (key) return key;
	const { trackerItemId } = event;
	if (trackerItemId == null) return undefined;
	return items.find((it) => it.source === "tracker" && it.id === trackerItemId)
		?.key;
}

/** Decides how a live event changes a list of work items. */
export function classifyLiveItemEvent(
	event: LiveItemEvent,
	items: readonly WorkItem[],
	deletedKeys: ReadonlySet<string>,
): LiveItemAction {
	if (RELOAD_EVENTS.has(event.type)) return { kind: "reload" };
	if (event.type === "card.deleted" || event.type === "tracker.deleted") {
		const key = resolveKey(event, items);
		if (key) return { kind: "remove", key };
		// A tracker delete for a row we never had changes nothing here.
		return event.trackerItemId != null
			? { kind: "ignore" }
			: { kind: "reload" };
	}
	if (!PATCH_EVENTS.has(event.type)) return { kind: "ignore" };
	if (isRebalanced(event)) return { kind: "reload" };
	const key = resolveKey(event, items);
	if (key && deletedKeys.has(key)) return { kind: "ignore" };
	if (key && items.some((it) => it.key === key)) return { kind: "patch", key };
	return { kind: "reload" };
}

/** Puts reads of a list in order; see `useTrackerProjectItems`. */
export type BeginRead = () => (existing: WorkItem, next: WorkItem) => boolean;

export interface LiveItemContext {
	itemsRef: MutableRefObject<WorkItem[]>;
	updateItems: (updater: (prev: WorkItem[]) => WorkItem[]) => void;
	/** Keys removed by events; shared with list loads so they are not revived. */
	deletedKeys: Set<string>;
	/** True while the item has a local write in flight. */
	hasPending: (key: string) => boolean;
	loadData: () => Promise<boolean>;
	fetchItem: (key: string) => Promise<WorkItem>;
	/** Call when a read starts; the answer says whether a row may take it. */
	beginRead?: BeginRead;
}

/**
 * Applies live events to a work-item list: one-row fetches for single-item
 * changes, local removal for deletes, and a full reload otherwise. Create one
 * per subscription and dispose it in the effect cleanup so a late response
 * from an old workspace never writes or reloads.
 */
export function createLiveItemHandler(ctx: LiveItemContext) {
	let disposed = false;
	const inFlight = new Set<string>();
	const rerun = new Set<string>();

	let reloading = false;
	let reloadQueued = false;

	/**
	 * Single-flight reload: a burst of events (e.g. keyless checklist or
	 * phase-release `card.updated`s) costs one reload plus one trailing one.
	 */
	const reload = () => {
		if (disposed) return;
		if (reloading) {
			reloadQueued = true;
			return;
		}
		reloading = true;
		void ctx.loadData().finally(() => {
			reloading = false;
			if (reloadQueued) {
				reloadQueued = false;
				reload();
			}
		});
	};

	/** Fetches one item; returns false when the caller must reload instead. */
	const fetchOnce = async (key: string): Promise<boolean> => {
		const wasProtected = ctx.hasPending(key);
		const mayInstall = ctx.beginRead?.();
		let next: WorkItem;
		try {
			next = await ctx.fetchItem(key);
		} catch {
			return false;
		}
		if (disposed || ctx.deletedKeys.has(key)) return true;
		if (next.redirectFrom || next.key !== key) return false;
		const merge = (it: WorkItem) =>
			mayInstall && !mayInstall(it, next)
				? it
				: mergeIncomingItem(it, next, wasProtected, ctx.hasPending);
		ctx.updateItems((prev) =>
			prev.map((it) => (it.key === key ? merge(it) : it)),
		);
		return true;
	};

	const refresh = async (key: string) => {
		inFlight.add(key);
		let ok = true;
		do {
			rerun.delete(key);
			ok = await fetchOnce(key);
		} while (ok && rerun.has(key) && !disposed);
		inFlight.delete(key);
		rerun.delete(key);
		if (!ok) reload();
	};

	const patch = (key: string) => {
		if (inFlight.has(key)) {
			rerun.add(key);
			return;
		}
		if (inFlight.size >= MAX_LIVE_ITEM_FETCHES) {
			reload();
			return;
		}
		void refresh(key);
	};

	const handle = (event: LiveItemEvent) => {
		if (disposed) return;
		const createdKey = event.type.endsWith(".created")
			? payloadKey(event)
			: undefined;
		if (createdKey) ctx.deletedKeys.delete(createdKey);
		const action = classifyLiveItemEvent(
			event,
			ctx.itemsRef.current,
			ctx.deletedKeys,
		);
		switch (action.kind) {
			case "patch":
				patch(action.key);
				return;
			case "remove":
				ctx.deletedKeys.add(action.key);
				// An unlisted key can be a Subtask, which its Task's row counts.
				if (!ctx.itemsRef.current.some((it) => it.key === action.key)) {
					reload();
					return;
				}
				ctx.updateItems((prev) => prev.filter((it) => it.key !== action.key));
				return;
			case "reload":
				reload();
				return;
			case "ignore":
				return;
		}
	};

	return {
		handle,
		dispose: () => {
			disposed = true;
		},
	};
}
