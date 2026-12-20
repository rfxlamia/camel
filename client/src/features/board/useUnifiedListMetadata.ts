import { useCallback, useRef, useState } from "react";
import type { ShowToast } from "../../shared/ToastContext";
import { createItemMutationQueue } from "../../shared/trackerItemMutationQueue";
import {
	createTrackerItemChanges,
	mergeIncomingItems,
	type TrackerVocabulary,
	type WorkItem,
} from "../tracker";
import type { UnifiedListCatalogs } from "./UnifiedListMetadata";

export function useUnifiedListMetadata(
	workspaceId: number,
	catalogs: UnifiedListCatalogs,
	statuses: TrackerVocabulary[],
	showToast: ShowToast,
	reload: () => Promise<boolean>,
) {
	const [items, setItems] = useState<WorkItem[]>();
	const itemsRef = useRef<WorkItem[]>([]);
	const [queue] = useState(createItemMutationQueue);
	const deletedKeysRef = useRef(new Set<string>());
	const recoveryBlockedItemKeysRef = useRef(new Set<string>());

	const updateItems = useCallback(
		(update: (previous: WorkItem[]) => WorkItem[]) => {
			itemsRef.current = update(itemsRef.current);
			setItems(itemsRef.current);
		},
		[],
	);

	const pendingKeys = useCallback(
		() =>
			new Set(
				itemsRef.current
					.filter((item) => queue.hasPending(item.key))
					.map((item) => item.key),
			),
		[queue],
	);
	const acceptRows = useCallback(
		(rows: WorkItem[], pending: ReadonlySet<string>) => {
			updateItems((current) =>
				mergeIncomingItems(
					current,
					rows.filter((row) => !deletedKeysRef.current.has(row.key)),
					pending,
					queue.hasPending,
				),
			);
			for (const row of rows)
				recoveryBlockedItemKeysRef.current.delete(row.key);
		},
		[queue, updateItems],
	);

	const changes = createTrackerItemChanges({
		workspaceId,
		queue,
		itemsRef,
		recoveryBlockedItemKeysRef,
		updateItems,
		showToast,
		loadData: reload,
		statusesRef: { current: statuses },
		prioritiesRef: { current: catalogs.priorities },
		labelsRef: { current: catalogs.labels ?? [] },
		membersRef: { current: catalogs.members ?? [] },
		editBoardDates: true,
	});

	return {
		items,
		pendingKeys,
		acceptRows,
		changes,
		itemsRef,
		updateItems,
		deletedKeysRef,
		hasPending: queue.hasPending,
	};
}
