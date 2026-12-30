import type { SubscribeLiveEvents } from "./useLiveItemSubscription";
export interface UseTrackerDetailDataOptions {
	workspaceId: number | null;
	routeKey: string | undefined;
	/** The task was deleted. Must be stable, like `onRenamed`. */
	onGone: () => void;
	/** The task has another key now. */
	onRenamed: (key: string) => void;
	refreshTrackerList: () => void;
	subscribeTrackerEvents?: SubscribeLiveEvents;
	/** `card.*` events, which arrive on their own registry. */
	subscribeCardEvents?: SubscribeLiveEvents;
	/** Changes when the live stream connects again. */
	connectionRevision?: number;
}
