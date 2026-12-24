import { type MutableRefObject, useEffect } from "react";
import { api } from "../../api";
import {
	type BeginRead,
	createLiveItemHandler,
	type LiveItemEvent,
} from "./trackerLiveItemEvent";
import type { WorkItem } from "./trackerTypes";

export type SubscribeLiveEvents = (
	handler: (event: LiveItemEvent) => void,
) => () => void;

export interface LiveItemSubscriptionOptions {
	workspaceId: number | null;
	/** `tracker.*` events. */
	subscribeTrackerEvents?: SubscribeLiveEvents;
	/** `card.*` events; the board stream sends them on their own registry. */
	subscribeCardEvents?: SubscribeLiveEvents;
	itemsRef: MutableRefObject<WorkItem[]>;
	updateItems: (updater: (prev: WorkItem[]) => WorkItem[]) => void;
	deletedKeysRef: MutableRefObject<Set<string>>;
	hasPending: (key: string) => boolean;
	loadData: () => Promise<boolean>;
	beginRead?: BeginRead;
	/** Sees each event first; return true when it handled the event itself. */
	intercept?: (event: LiveItemEvent) => boolean;
}

/**
 * Patches a work-item list in place from live tracker and card events, one
 * fetch per changed item, and reloads only for events it cannot patch. A
 * workspace switch or unmount disposes the handler so late responses are
 * dropped.
 */
export function useLiveItemSubscription({
	workspaceId,
	subscribeTrackerEvents,
	subscribeCardEvents,
	itemsRef,
	updateItems,
	deletedKeysRef,
	hasPending,
	loadData,
	beginRead,
	intercept,
}: LiveItemSubscriptionOptions): void {
	// Declared before the subscribe effect so a workspace switch clears the
	// old workspace's deleted keys before the new handler can see an event.
	// biome-ignore lint/correctness/useExhaustiveDependencies: workspaceId is the intentional trigger
	useEffect(() => {
		deletedKeysRef.current.clear();
	}, [workspaceId, deletedKeysRef]);

	useEffect(() => {
		if (workspaceId === null) return;
		if (!subscribeTrackerEvents && !subscribeCardEvents) return;
		const wsId = workspaceId;
		const live = createLiveItemHandler({
			itemsRef,
			updateItems,
			deletedKeys: deletedKeysRef.current,
			hasPending,
			loadData,
			beginRead,
			fetchItem: (key) => api.getWorkItem(wsId, key),
		});
		const onEvent = (event: LiveItemEvent) => {
			if (intercept?.(event)) return;
			live.handle(event);
		};
		const unsubscribers = [subscribeTrackerEvents, subscribeCardEvents].map(
			(subscribe) => subscribe?.(onEvent),
		);
		return () => {
			for (const unsubscribe of unsubscribers) unsubscribe?.();
			live.dispose();
		};
	}, [
		subscribeTrackerEvents,
		subscribeCardEvents,
		workspaceId,
		itemsRef,
		updateItems,
		deletedKeysRef,
		hasPending,
		loadData,
		beginRead,
		intercept,
	]);
}
