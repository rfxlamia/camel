import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../api";
import type { LiveItemEvent } from "./trackerLiveItemEvent";
import type { WorkItem } from "./trackerTypes";
import type { SubscribeLiveEvents } from "./useLiveItemSubscription";

/** Where a Task's Subtasks come from, and what tells they changed. */
export interface SubtaskSource {
	workspaceId: number | null;
	subscribeTrackerEvents?: SubscribeLiveEvents;
	subscribeCardEvents?: SubscribeLiveEvents;
	/** Rises when the event stream reconnects, so missed events are made up. */
	connectionRevision?: number;
}

function concerns(
	event: LiveItemEvent,
	taskId: number,
	subtasks: readonly WorkItem[],
): boolean {
	const payload = event.payload as
		| { key?: unknown; parentId?: unknown }
		| undefined;
	if (payload?.parentId === taskId) return true;
	return subtasks.some(
		({ id, key }) =>
			key === payload?.key || id === event.cardId || id === event.trackerItemId,
	);
}

/** One Task's Subtasks, kept live. `subtasks` is null until they are loaded. */
export function useSubtasks(
	{
		workspaceId,
		subscribeTrackerEvents,
		subscribeCardEvents,
		connectionRevision,
	}: SubtaskSource,
	taskId: number,
	taskKey: string,
	/** Loads the list again when it changes. */
	reloadKey?: string,
) {
	const owner = `${workspaceId}:${taskId}`;
	const [loaded, setLoaded] = useState<{ owner: string; rows: WorkItem[] }>();
	const [failed, setFailed] = useState(false);
	const [loads, setLoads] = useState(0);
	const reloadRef = useRef<(() => void) | null>(null);

	// biome-ignore lint/correctness/useExhaustiveDependencies: a reconnected event stream or a new key needs a fresh list
	useEffect(() => {
		if (workspaceId === null) return;
		let active = true;
		let loading = false;
		let queued = false;
		/** Null while the listed rows are unknown, so any event counts. */
		let rows: WorkItem[] | null = null;

		const reload = async () => {
			if (!active) return;
			if (loading) {
				queued = true;
				return;
			}
			loading = true;
			setFailed(false);
			try {
				const next = await api.listSubtasks(workspaceId, taskKey);
				if (!active) return;
				rows = next;
				setLoaded({ owner, rows: next });
			} catch {
				if (!active) return;
				rows = null;
				setFailed(true);
			}
			loading = false;
			setLoads((count) => count + 1);
			if (queued) {
				queued = false;
				void reload();
			}
		};
		reloadRef.current = () => void reload();
		void reload();

		const onEvent = (event: LiveItemEvent) => {
			// Whoever left the workspace is no longer assigned to anything.
			if (event.type === "membership.removed") {
				void reload();
				return;
			}
			if (!/^(card|tracker)\./.test(event.type)) return;
			if (loading || rows === null || concerns(event, taskId, rows))
				void reload();
		};
		const unsubscribers = [subscribeTrackerEvents, subscribeCardEvents].map(
			(subscribe) => subscribe?.(onEvent),
		);
		return () => {
			active = false;
			for (const unsubscribe of unsubscribers) unsubscribe?.();
		};
	}, [
		workspaceId,
		taskId,
		taskKey,
		owner,
		subscribeTrackerEvents,
		subscribeCardEvents,
		connectionRevision,
		reloadKey,
	]);

	const reload = useCallback(() => reloadRef.current?.(), []);
	return {
		subtasks: loaded?.owner === owner ? loaded.rows : null,
		failed,
		/** Finished loads, failed ones too: each may follow a change. */
		loads,
		reload,
	};
}
