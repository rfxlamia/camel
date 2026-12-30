import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../api";
import {
	type DetailDraft,
	isParentEvent,
	type OvertakenDraft,
	overtakeDraft,
	scheduleEnd,
	stillOvertaken,
	trackerEventKey,
} from "./trackerDetailPatch";
import type { LiveItemEvent } from "./trackerLiveItemEvent";
import type { TrackerEvent, WorkItem } from "./trackerTypes";
import { useArchivedProjects } from "./useArchivedProjects";
import type { SubscribeLiveEvents } from "./useLiveItemSubscription";
import { useReconnect } from "./useReconnect";
import { useTrackerDetailCatalogs } from "./useTrackerDetailCatalogs";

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

/**
 * Owns the task drawer's server copy, the editable draft built on it, the
 * changelog. The rail catalogs come along. Live events reload or close it.
 */
export function useTrackerDetailData({
	workspaceId,
	routeKey,
	onGone,
	onRenamed,
	refreshTrackerList,
	subscribeTrackerEvents,
	subscribeCardEvents,
	connectionRevision,
}: UseTrackerDetailDataOptions) {
	const [item, setItem] = useState<WorkItem | null>(null);
	const [events, setEvents] = useState<TrackerEvent[]>([]);
	const { reloadCatalogs, ...catalogs } = useTrackerDetailCatalogs(workspaceId);
	// The rail names the project of an archived item (#564) too.
	const { projects: archivedProjects } = useArchivedProjects({
		workspaceId,
		shown: item?.projectArchived === true,
		subscribeTrackerEvents,
		connectionRevision,
	});
	const archivedProject = item?.projectArchived
		? archivedProjects?.find(({ id }) => id === item.projectId)
		: undefined;
	const [title, setTitle] = useState("");
	const [description, setDescription] = useState("");
	const [startDate, setStartDate] = useState("");
	const [endDate, setEndDate] = useState("");
	const [loading, setLoading] = useState(true);
	// The server copy is the draft's baseline, so `item` doubles as it. A
	// property PATCH or an SSE refresh moves the baseline without touching the
	// draft — see applyItem.
	const itemRef = useRef<WorkItem | null>(null);
	const loadSeqRef = useRef(0);
	const mountedRef = useRef(false);
	const draftRef = useRef<DetailDraft>({
		title,
		description,
		startDate,
		endDate,
	});
	draftRef.current = { title, description, startDate, endDate };
	const overtakenRef = useRef<OvertakenDraft | null>(null);

	const applyItem = useCallback((next: WorkItem) => {
		const prev = itemRef.current;
		if (prev) {
			overtakenRef.current = overtakeDraft(
				overtakenRef.current,
				draftRef.current,
				prev,
				next,
			);
		}
		itemRef.current = next;
		setItem(next);
		// An unsaved draft survives a refresh; a clean field follows the server.
		setTitle((draft) => (prev && draft !== prev.title ? draft : next.title));
		setDescription((draft) =>
			prev && draft !== (prev.description ?? "")
				? draft
				: (next.description ?? ""),
		);
		setStartDate((draft) =>
			prev && draft !== (prev.startDate ?? "") ? draft : (next.startDate ?? ""),
		);
		setEndDate((draft) =>
			prev && draft !== (scheduleEnd(prev) ?? "")
				? draft
				: (scheduleEnd(next) ?? ""),
		);
	}, []);

	/**
	 * The version to save `draft` with. A refresh that overtook a drafted field
	 * leaves the older one, so the server refuses and the member hears of it.
	 */
	const draftVersion = (draft: DetailDraft, latest: WorkItem) => {
		overtakenRef.current = stillOvertaken(overtakenRef.current, draft, latest);
		return overtakenRef.current?.version ?? latest.version;
	};

	/** The member was told that the item changed; the next save is on purpose. */
	const acceptOvertaken = () => {
		overtakenRef.current = null;
	};

	/** Replaces the baseline and resets every draft field to it. */
	const resetToItem = (next: WorkItem) => {
		acceptOvertaken();
		itemRef.current = next;
		setItem(next);
		setTitle(next.title);
		setDescription(next.description ?? "");
		setStartDate(next.startDate ?? "");
		setEndDate(scheduleEnd(next) ?? "");
	};

	/** Load generation when a write starts; see `supersedeLoadsSince`. */
	const writeStart = () => loadSeqRef.current;

	/**
	 * Applied write results are newer than any load already in flight when the
	 * write started, so drop those loads (and their pending `loading` reset).
	 */
	const supersedeLoadsSince = (seq: number) => {
		if (loadSeqRef.current !== seq) return;
		loadSeqRef.current += 1;
		setLoading(false);
	};

	/** Rebases on a saved item, keeping drafts edited after the save started. */
	const rebaseAfterSave = (next: WorkItem, sent: DetailDraft) => {
		acceptOvertaken();
		itemRef.current = next;
		setItem(next);
		setTitle((d) => (d === sent.title ? next.title : d));
		setDescription((d) =>
			d === sent.description ? (next.description ?? "") : d,
		);
		setStartDate((d) => (d === sent.startDate ? (next.startDate ?? "") : d));
		setEndDate((d) => (d === sent.endDate ? (scheduleEnd(next) ?? "") : d));
	};

	const loadItem = useCallback(async () => {
		if (workspaceId === null || !routeKey) return;
		const seq = ++loadSeqRef.current;
		const key = routeKey;
		setLoading(true);
		try {
			const [loaded, changelog] = await Promise.all([
				api.getWorkItem(workspaceId, key),
				api.getWorkItemChangelog(workspaceId, key),
			]);

			// Once the drawer is gone, following a new key would open it again.
			if (seq !== loadSeqRef.current || !mountedRef.current) return;

			if (loaded.canonicalKey && loaded.redirectFrom) {
				onRenamed(loaded.canonicalKey);
				return;
			}

			applyItem(loaded);
			setEvents(changelog.events);
		} finally {
			if (seq === loadSeqRef.current) {
				setLoading(false);
			}
		}
	}, [workspaceId, applyItem, onRenamed, routeKey]);

	const refreshItem = useCallback(() => {
		// A failed load keeps what is shown, or says there is no such task.
		loadItem().catch(() => undefined);
	}, [loadItem]);

	useEffect(() => {
		mountedRef.current = true;
		refreshItem();
		return () => {
			mountedRef.current = false;
		};
	}, [refreshItem]);

	// Ending or deleting a sprint, or turning sprint planning off, changes the
	// Task without an event of its own, only one of its project (#409).
	const reloadAll = useCallback(async () => {
		try {
			await Promise.all([loadItem(), reloadCatalogs()]);
		} catch {
			// The page keeps what it shows; the next event tries again.
		}
	}, [loadItem, reloadCatalogs]);

	useReconnect(connectionRevision, reloadAll);

	useEffect(() => {
		if (!item) return;
		const onEvent = (event: LiveItemEvent) => {
			if (
				event.type.startsWith("tracker.project.") ||
				// Whoever left the workspace is no longer assigned to anything.
				event.type === "membership.removed"
			) {
				void reloadAll();
				return;
			}
			if (isParentEvent(event, item.parent)) {
				refreshItem();
				return;
			}
			if (!trackerEventKey(event, item.key, item.id, item.columnId)) return;

			if (event.type === "tracker.deleted") {
				refreshTrackerList();
				onGone();
				return;
			}

			if (
				event.type === "tracker.updated" ||
				event.type === "card.updated" ||
				event.type === "card.moved" ||
				event.type === "card.reordered"
			) {
				refreshItem();
			}

			if (event.type === "card.deleted") {
				refreshTrackerList();
				onGone();
			}
		};
		const unsubscribers = [subscribeTrackerEvents, subscribeCardEvents].map(
			(subscribe) => subscribe?.(onEvent),
		);
		return () => {
			for (const unsubscribe of unsubscribers) unsubscribe?.();
		};
	}, [
		subscribeTrackerEvents,
		subscribeCardEvents,
		item,
		onGone,
		refreshTrackerList,
		refreshItem,
		reloadAll,
	]);

	// Deliberately swallows its own failure: the write it follows already
	// succeeded, so a stale feed must not be reported as a failed save.
	const refreshChangelog = async (key: string) => {
		if (workspaceId === null) return;
		try {
			const changelog = await api.getWorkItemChangelog(workspaceId, key);
			setEvents(changelog.events);
		} catch {
			// Feed catches up on the next load.
		}
	};

	return {
		item,
		itemRef,
		events,
		...catalogs,
		projects: archivedProject
			? [...catalogs.projects, archivedProject]
			: catalogs.projects,
		archivedProject,
		loading,
		draft: { title, description, startDate, endDate },
		setTitle,
		setDescription,
		setStartDate,
		setEndDate,
		applyItem,
		draftVersion,
		acceptOvertaken,
		resetToItem,
		rebaseAfterSave,
		writeStart,
		supersedeLoadsSince,
		loadItem,
		reloadAll,
		refreshChangelog,
	};
}

export type TrackerDetailData = ReturnType<typeof useTrackerDetailData>;
