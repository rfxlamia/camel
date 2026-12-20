import { useCallback, useRef, useState } from "react";
import { createItemMutationQueue } from "../../shared/trackerItemMutationQueue";
import { mergeIncomingItems } from "./trackerItemPatch";
import type { WorkItem } from "./trackerTypes";

/**
 * A project page's work items with a ref that is current between renders,
 * a per-item write queue, and list loads that never step an item back past
 * a newer local version, a value whose write is still in flight, or a row
 * a live event deleted.
 */
export function useTrackerProjectItems() {
	const [items, setItems] = useState<WorkItem[]>([]);
	const itemsRef = useRef(items);
	itemsRef.current = items;
	const queueRef = useRef(createItemMutationQueue());
	const loadSeqRef = useRef(0);
	/** Keys deleted by an event; a load that started earlier must not revive them. */
	const deletedKeysRef = useRef(new Set<string>());
	/** Optimistic writes that bypass the queue, counted per item key. */
	const directWritesRef = useRef(new Map<string, number>());

	/** True while the item has a queued or direct write in flight. */
	const hasPending = useCallback(
		(key: string) =>
			queueRef.current.hasPending(key) ||
			(directWritesRef.current.get(key) ?? 0) > 0,
		[],
	);

	/** Marks a direct optimistic write as in flight; call the result when it settles. */
	const trackWrite = useCallback((key: string) => {
		const writes = directWritesRef.current;
		writes.set(key, (writes.get(key) ?? 0) + 1);
		return () => {
			const left = (writes.get(key) ?? 1) - 1;
			if (left > 0) writes.set(key, left);
			else writes.delete(key);
		};
	}, []);

	const updateItems = useCallback(
		(updater: (prev: WorkItem[]) => WorkItem[]) => {
			const next = updater(itemsRef.current);
			itemsRef.current = next;
			setItems(next);
		},
		[],
	);

	/** Call when a list load starts; the returned function installs its result. */
	const beginItemsLoad = useCallback(() => {
		const seq = ++loadSeqRef.current;
		const protectedKeys = new Set(
			itemsRef.current.filter((it) => hasPending(it.key)).map((it) => it.key),
		);
		return (incoming: WorkItem[]) => {
			if (seq !== loadSeqRef.current) return;
			updateItems((current) =>
				mergeIncomingItems(
					current,
					incoming.filter((it) => !deletedKeysRef.current.has(it.key)),
					protectedKeys,
					hasPending,
				),
			);
		};
	}, [updateItems, hasPending]);

	const enqueue = useCallback(
		(itemKey: string, task: () => Promise<void>) =>
			void queueRef.current.enqueue(itemKey, task),
		[],
	);

	return {
		queue: queueRef.current,
		items,
		itemsRef,
		updateItems,
		beginItemsLoad,
		enqueue,
		hasPending,
		trackWrite,
		deletedKeysRef,
	};
}
