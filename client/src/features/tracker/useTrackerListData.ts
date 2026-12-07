import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../api";
import type { ShowToast } from "../../shared/ToastContext";
import { createItemMutationQueue } from "../../shared/trackerItemMutationQueue";
import { sortStatusesByPosition } from "../../shared/trackerUtils";
import type { WorkspaceMember } from "../../types";
import type { TrackerAuxiliaryLoadState } from "./trackerAuxiliaryState";
import {
	createTrackerItemChanges,
	type RevealTrackerGroup,
	type TrackerItemChanges,
} from "./trackerItemChanges";
import { mergeIncomingItems } from "./trackerItemPatch";
import type {
	TrackerProject,
	TrackerVocabulary,
	WorkItem,
} from "./trackerTypes";

type TrackerListEvent = {
	type: string;
	payload?: unknown;
	trackerItemId?: number;
};

/** Events that make the list reload from the server. */
const RELOAD_EVENTS = new Set([
	"card.created",
	"card.updated",
	"card.moved",
	"card.reordered",
	"card.deleted",
	"tracker.project.created",
	"tracker.project.updated",
	"tracker.project.deleted",
	"tracker.phase.created",
	"tracker.phase.updated",
	"tracker.phase.deleted",
	"tracker.created",
	"tracker.updated",
]);

export interface UseTrackerListDataOptions {
	workspaceId: number | null;
	showToast: ShowToast;
	subscribeTrackerEvents?: (
		handler: (event: TrackerListEvent) => void,
	) => () => void;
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
		const [labelResult, memberResult] = await Promise.all([
			api
				.listTrackerVocabularies(wsId, "label")
				.then((data) => ({ data, state: "ready" as const }))
				.catch(() => ({
					data: [] as TrackerVocabulary[],
					state: "failed" as const,
				})),
			api
				.getWorkspaceMembers(wsId)
				.then((result) => ({ data: result.members, state: "ready" as const }))
				.catch(() => ({
					data: [] as WorkspaceMember[],
					state: "failed" as const,
				})),
		]);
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

	useEffect(() => {
		if (!subscribeTrackerEvents) return;
		return subscribeTrackerEvents((event) => {
			const { payload } = event;
			if (
				event.type === "tracker.vocabulary.created" &&
				payload &&
				typeof payload === "object" &&
				"kind" in payload &&
				payload.kind === "status"
			) {
				const vocab = payload as TrackerVocabulary;
				sessionCreatedStatusIdsRef.current.add(vocab.id);
				setStatuses((prev) =>
					sortStatusesByPosition(
						prev.some((s) => s.id === vocab.id) ? prev : [...prev, vocab],
					),
				);
				return;
			}
			if (event.type === "tracker.deleted") {
				const deletedKey = (payload as { key?: string } | undefined)?.key;
				const { trackerItemId } = event;
				if (deletedKey) deletedKeysRef.current.add(deletedKey);
				updateItems((prev) =>
					prev.filter((item) => {
						if (deletedKey) return item.key !== deletedKey;
						if (trackerItemId != null && item.source === "tracker") {
							return item.id !== trackerItemId;
						}
						return true;
					}),
				);
				return;
			}
			if (RELOAD_EVENTS.has(event.type)) void loadData();
		});
	}, [subscribeTrackerEvents, loadData, updateItems]);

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
