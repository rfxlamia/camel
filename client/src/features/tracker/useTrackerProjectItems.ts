import { useCallback, useRef, useState } from "react";
import { createItemMutationQueue } from "../../shared/trackerItemMutationQueue";
import { mergeIncomingItems } from "./trackerItemPatch";
import type { WorkItem } from "./trackerTypes";

/**
 * A project page's work items with a ref that is current between renders,
 * a per-item write queue, and list loads that never step an item back past
 * a newer local version or a value whose write is still queued.
 */
export function useTrackerProjectItems() {
	const [items, setItems] = useState<WorkItem[]>([]);
	const itemsRef = useRef(items);
	itemsRef.current = items;
	const queueRef = useRef(createItemMutationQueue());
	const loadSeqRef = useRef(0);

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
		const hasPending = (key: string) => queueRef.current.hasPending(key);
		const protectedKeys = new Set(
			itemsRef.current.filter((it) => hasPending(it.key)).map((it) => it.key),
		);
		return (incoming: WorkItem[]) => {
			if (seq !== loadSeqRef.current) return;
			updateItems((current) =>
				mergeIncomingItems(current, incoming, protectedKeys, hasPending),
			);
		};
	}, [updateItems]);

	const enqueue = useCallback(
		(itemKey: string, task: () => Promise<void>) =>
			void queueRef.current.enqueue(itemKey, task),
		[],
	);

	return { items, itemsRef, updateItems, beginItemsLoad, enqueue };
}
