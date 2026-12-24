import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../api";
import { useShowToast } from "../../shared/ToastContext";
import type { WorkItem } from "../../types";
import { mergeIncomingItems, useLiveItemSubscription } from "../tracker";
import type { useBoard } from "./BoardContext";

const NONE: readonly WorkItem[] = [];
const NO_KEYS: ReadonlySet<string> = new Set();
/** These rows are only read, so none ever waits for a save. */
const hasPending = () => false;

/**
 * The workspace's tasks without a column (#490), which the board itself leaves
 * out. Live events change single rows, as in List; a reconnect loads all again,
 * and a failed load keeps the last rows. `null` loads nothing.
 */
export function useUnplacedTasks(
	workspaceId: number | null,
	{
		columns,
		connectionRevision,
		subscribeTrackerEvents,
		subscribeCardEvents,
	}: Pick<
		ReturnType<typeof useBoard>,
		| "columns"
		| "connectionRevision"
		| "subscribeTrackerEvents"
		| "subscribeCardEvents"
	>,
): readonly WorkItem[] {
	const showToast = useShowToast();
	// The board first: its own error says enough when nothing can load.
	const loadFor = columns === null ? null : workspaceId;
	const [answer, setAnswer] = useState<{
		workspaceId: number | null;
		/** Cards too, so that an event about one finds its row. */
		items: WorkItem[];
	} | null>(null);
	const itemsRef = useRef<WorkItem[]>([]);
	const itemsFor = useRef(loadFor);
	const deletedKeysRef = useRef(new Set<string>());
	const latestRequest = useRef(0);
	/** The workspace that has rows, or was told that they could not load. */
	const settledFor = useRef<number | null>(null);

	const updateItems = useCallback(
		(update: (previous: WorkItem[]) => WorkItem[]) => {
			itemsRef.current = update(itemsRef.current);
			setAnswer({ workspaceId: loadFor, items: itemsRef.current });
		},
		[loadFor],
	);

	const loadData = useCallback(async () => {
		if (loadFor === null) return false;
		const request = ++latestRequest.current;
		try {
			const rows = await api.listWorkItems(loadFor);
			if (request !== latestRequest.current) return false;
			settledFor.current = loadFor;
			updateItems((current) =>
				mergeIncomingItems(
					current,
					rows.filter((row) => !deletedKeysRef.current.has(row.key)),
					NO_KEYS,
					hasPending,
				),
			);
			return true;
		} catch {
			if (request !== latestRequest.current) return false;
			if (settledFor.current !== loadFor)
				showToast("Couldn't load tasks without a column.", "error");
			settledFor.current = loadFor;
			return false;
		}
	}, [loadFor, updateItems, showToast]);

	// Before the subscription, so no event meets another workspace's rows: two
	// workspaces can use the same keys.
	// biome-ignore lint/correctness/useExhaustiveDependencies: events sent while the stream was down are lost, so a new connection loads again.
	useEffect(() => {
		if (loadFor !== null && itemsFor.current !== loadFor) {
			itemsFor.current = loadFor;
			itemsRef.current = [];
		}
		void loadData();
		return () => {
			// Whatever is still loading is no longer wanted.
			latestRequest.current++;
		};
	}, [loadFor, loadData, connectionRevision]);

	useLiveItemSubscription({
		workspaceId: loadFor,
		subscribeTrackerEvents,
		subscribeCardEvents,
		itemsRef,
		updateItems,
		deletedKeysRef,
		hasPending,
		loadData,
	});

	const items =
		loadFor !== null && answer?.workspaceId === loadFor ? answer.items : NONE;
	return useMemo(() => {
		// The board can be ahead of these rows: what it shows has a column.
		const placed = new Set(
			columns?.flatMap((column) => column.cards.map((card) => card.id)),
		);
		const tasks = items.filter(
			(item) => item.source === "tracker" && !placed.has(item.id),
		);
		return tasks.length > 0 ? tasks : NONE;
	}, [items, columns]);
}
