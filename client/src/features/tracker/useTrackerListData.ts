import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../api";
import type { ShowToast } from "../../shared/ToastContext";
import { createItemMutationQueue } from "../../shared/trackerItemMutationQueue";
import { sortStatusesByPosition } from "../../shared/trackerUtils";
import type { WorkspaceMember } from "../../types";
import { loadListOptions } from "./loadListOptions";
import type { TrackerAuxiliaryLoadState } from "./trackerAuxiliaryState";
import {
	createTrackerItemChanges,
	type RevealTrackerGroup,
	type TrackerItemChanges,
} from "./trackerItemChanges";
import { mergeIncomingItems } from "./trackerItemPatch";
import type { LiveItemEvent } from "./trackerLiveItemEvent";
import type {
	TrackerProject,
	TrackerVocabulary,
	WorkItem,
} from "./trackerTypes";
import {
	type SubscribeLiveEvents,
	useLiveItemSubscription,
} from "./useLiveItemSubscription";

export interface UseTrackerListDataOptions {
	workspaceId: number | null;
	showToast: ShowToast;
	subscribeTrackerEvents?: SubscribeLiveEvents;
	/** Board `card.*` events, which arrive on their own registry. */
	subscribeCardEvents?: SubscribeLiveEvents;
	registerRefreshTrackerList: (fn: (() => void) | null) => void;
	revealGroup: RevealTrackerGroup;
}

export interface TrackerListData extends TrackerItemChanges {
	statuses: TrackerVocabulary[];
	priorities: TrackerVocabulary[];
	items: WorkItem[];
	projects: TrackerProject[];
	labels: TrackerVocabulary[];
	members: WorkspaceMember[];
	labelsLoadState: TrackerAuxiliaryLoadState;
	membersLoadState: TrackerAuxiliaryLoadState;
	loading: boolean;
	loadFailed: boolean;
	/** Status ids created live this session; their empty groups stay visible. */
	sessionCreatedStatusIds: ReadonlySet<number>;
	loadData: () => Promise<boolean>;
}

/**
 * Owns the Tracker list data: primary and auxiliary loads, stale-response
 * guards, version-aware merges, live events, and queued optimistic edits.
 */
export function useTrackerListData({
	workspaceId,
	showToast,
	subscribeTrackerEvents,
	subscribeCardEvents,
	registerRefreshTrackerList,
	revealGroup,
}: UseTrackerListDataOptions): TrackerListData {
	const [statuses, setStatuses] = useState<TrackerVocabulary[]>([]);
	const [priorities, setPriorities] = useState<TrackerVocabulary[]>([]);
	const [items, setItems] = useState<WorkItem[]>([]);
	const [projects, setProjects] = useState<TrackerProject[]>([]);
	const [labels, setLabels] = useState<TrackerVocabulary[]>([]);
	const [members, setMembers] = useState<WorkspaceMember[]>([]);
	const [labelsLoadState, setLabelsLoadState] =
		useState<TrackerAuxiliaryLoadState>("loading");
	const [membersLoadState, setMembersLoadState] =
		useState<TrackerAuxiliaryLoadState>("loading");
	const [loading, setLoading] = useState(true);
	const [loadFailed, setLoadFailed] = useState(false);
	const mutationQueueRef = useRef(createItemMutationQueue());
	const itemsRef = useRef<WorkItem[]>(items);
	itemsRef.current = items;
	const statusesRef = useRef(statuses);
	statusesRef.current = statuses;
	const prioritiesRef = useRef(priorities);
	prioritiesRef.current = priorities;
	const labelsRef = useRef(labels);
	labelsRef.current = labels;
	const membersRef = useRef(members);
	membersRef.current = members;
	const recoveryBlockedItemKeysRef = useRef(new Set<string>());
	const sessionCreatedStatusIdsRef = useRef<Set<number>>(new Set());
	/** Monotonic id so a slower stale loadData cannot clobber a newer one. */
	const loadSeqRef = useRef(0);
	/** Keys deleted by an event; a list load that started earlier must not revive them. */
	const deletedKeysRef = useRef(new Set<string>());
	const projectsLenRef = useRef(0);
	projectsLenRef.current = projects.length;

	// biome-ignore lint/correctness/useExhaustiveDependencies: workspaceId is the intentional trigger
	useEffect(() => {
		setLabels([]);
		setMembers([]);
		setLabelsLoadState("loading");
		setMembersLoadState("loading");
	}, [workspaceId]);

	const replaceItems = useCallback(
		(next: WorkItem[], protectedItemKeys: ReadonlySet<string>) => {
			const merged = mergeIncomingItems(
				itemsRef.current,
				next.filter((it) => !deletedKeysRef.current.has(it.key)),
				protectedItemKeys,
				(key) => mutationQueueRef.current.hasPending(key),
			);
			itemsRef.current = merged;
			setItems(merged);
		},
		[],
	);

	const updateItems = useCallback(
		(updater: (prev: WorkItem[]) => WorkItem[]) => {
			const next = updater(itemsRef.current);
			itemsRef.current = next;
			setItems(next);
		},
		[],
	);

	const loadAuxiliary = useCallback(async (wsId: number, seq: number) => {
		const { labelResult, memberResult } = await loadListOptions(wsId);
		if (seq !== loadSeqRef.current) return;
		setLabels(labelResult.data);
		setLabelsLoadState(labelResult.state);
		setMembers(memberResult.data);
		setMembersLoadState(memberResult.state);
	}, []);

	const loadData = useCallback(async (): Promise<boolean> => {
		if (workspaceId === null) return false;
		const seq = ++loadSeqRef.current;
		const protectedItemKeys = new Set(
			itemsRef.current
				.filter((item) => mutationQueueRef.current.hasPending(item.key))
				.map((item) => item.key),
		);
		// Only the empty first paint needs a full-page spinner; background
		// refreshes keep whatever is already on screen.
		if (itemsRef.current.length === 0 && projectsLenRef.current === 0) {
			setLoading(true);
		}
		let primaryOk = false;
		try {
			const [statusList, priorityList, itemList, projectList] =
				await Promise.all([
					api.listTrackerVocabularies(workspaceId, "status"),
					api.listTrackerVocabularies(workspaceId, "priority"),
					api.listWorkItems(workspaceId),
					api.listTrackerProjects(workspaceId),
				]);
			if (seq !== loadSeqRef.current) return false;
			setStatuses(sortStatusesByPosition(statusList));
			setPriorities(priorityList);
			replaceItems(itemList, protectedItemKeys);
			for (const item of itemList) {
				recoveryBlockedItemKeysRef.current.delete(item.key);
			}
			setProjects(projectList);
			setLoadFailed(false);
			primaryOk = true;
			return true;
		} catch {
			if (seq !== loadSeqRef.current) return false;
			// A failed background refresh must not blank a page that already has
			// rows on it, so the retry panel is gated on having nothing to show.
			setLoadFailed(true);
			showToast(
				"Couldn't load the tracker. Check your connection and try again.",
				"error",
			);
			return false;
		} finally {
			if (seq === loadSeqRef.current) {
				setLoading(false);
				if (primaryOk) void loadAuxiliary(workspaceId, seq);
			}
		}
	}, [workspaceId, showToast, replaceItems, loadAuxiliary]);

	useEffect(() => {
		void loadData();
	}, [loadData]);

	useEffect(() => {
		registerRefreshTrackerList(() => {
			void loadData();
		});
		return () => registerRefreshTrackerList(null);
	}, [loadData, registerRefreshTrackerList]);

	const hasPending = useCallback(
		(key: string) => mutationQueueRef.current.hasPending(key),
		[],
	);

	/** A new status shows its (empty) group at once, before any reload. */
	const interceptStatusCreated = useCallback((event: LiveItemEvent) => {
		const { payload } = event;
		if (
			event.type !== "tracker.vocabulary.created" ||
			!payload ||
			typeof payload !== "object" ||
			!("kind" in payload) ||
			payload.kind !== "status"
		) {
			return false;
		}
		const vocab = payload as TrackerVocabulary;
		sessionCreatedStatusIdsRef.current.add(vocab.id);
		setStatuses((prev) =>
			sortStatusesByPosition(
				prev.some((s) => s.id === vocab.id) ? prev : [...prev, vocab],
			),
		);
		return true;
	}, []);

	useLiveItemSubscription({
		workspaceId,
		subscribeTrackerEvents,
		subscribeCardEvents,
		itemsRef,
		updateItems,
		deletedKeysRef,
		hasPending,
		loadData,
		intercept: interceptStatusCreated,
	});

	const changes = createTrackerItemChanges({
		workspaceId,
		itemsRef,
		recoveryBlockedItemKeysRef,
		updateItems,
		showToast,
		loadData,
		queue: mutationQueueRef.current,
		statusesRef,
		prioritiesRef,
		labelsRef,
		membersRef,
		revealGroup,
	});

	return {
		...changes,
		statuses,
		priorities,
		items,
		projects,
		labels,
		members,
		labelsLoadState,
		membersLoadState,
		loading,
		loadFailed,
		sessionCreatedStatusIds: sessionCreatedStatusIdsRef.current,
		loadData,
	};
}
