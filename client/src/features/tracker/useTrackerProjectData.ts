import { arrayMove } from "@dnd-kit/sortable";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../api";
import type { DragMode } from "../../shared/gantt/ganttDates";
import type { ShowToast } from "../../shared/ToastContext";
import { sortStatusesByPosition } from "../../shared/trackerUtils";
import { reorderWorkItem } from "../../shared/workItemMutations";
import { refusalReason } from "./projectSaveError";
import { rescheduleItem as reschedule } from "./timelineReschedule";
import { mergeWritten } from "./trackerItemPatch";
import {
	optimisticReorderPosition,
	reorderNeighborBody,
	sortByPosition,
} from "./trackerProjectOrdering";
import {
	appendPhase,
	installProjects,
	replacePhase,
	replaceProject,
} from "./trackerProjectState";
import type {
	TrackerPhase,
	TrackerProject,
	TrackerVocabulary,
	WorkItem,
} from "./trackerTypes";
import {
	type SubscribeLiveEvents,
	useLiveItemSubscription,
} from "./useLiveItemSubscription";
import { useProjectEditors } from "./useProjectEditors";
import { useTaskPlanning } from "./useTaskPlanning";
import { useTrackerProjectItems } from "./useTrackerProjectItems";

export interface UseTrackerProjectDataOptions {
	workspaceId: number | null;
	/** Route project id; `null` when the URL param is not a positive integer. */
	projectId: number | null;
	showToast: ShowToast;
	subscribeTrackerEvents?: SubscribeLiveEvents;
	/** Board `card.*` events, which arrive on their own registry. */
	subscribeCardEvents?: SubscribeLiveEvents;
	connectionRevision?: number;
}

/**
 * Owns one Tracker project page's data: loads, live reloads, the phase
 * buckets, and optimistic status and reorder writes.
 */
export function useTrackerProjectData({
	workspaceId,
	projectId,
	showToast,
	subscribeTrackerEvents,
	subscribeCardEvents,
	connectionRevision,
}: UseTrackerProjectDataOptions) {
	const [projects, setProjects] = useState<TrackerProject[]>([]);
	const [statuses, setStatuses] = useState<TrackerVocabulary[]>([]);
	const [priorities, setPriorities] = useState<TrackerVocabulary[]>([]);
	const [loading, setLoading] = useState(true);
	const [loadError, setLoadError] = useState(false);
	const [loadSucceeded, setLoadSucceeded] = useState(false);
	const loadSeqRef = useRef({ started: 0, installed: 0 });
	const reorderSeqMapRef = useRef<Map<string, number>>(new Map());

	const {
		items,
		itemsRef,
		updateItems,
		beginRead,
		beginItemsLoad,
		queue,
		enqueue,
		hasPending,
		trackWrite,
		deletedKeysRef,
	} = useTrackerProjectItems();
	const recoveryBlockedItemKeysRef = useRef(new Set<string>());

	const loadData = useCallback(async (): Promise<boolean> => {
		if (workspaceId === null) return false;
		setLoading(true);
		setLoadError(false);
		const installItems = beginItemsLoad();
		const seq = ++loadSeqRef.current.started;
		try {
			const [projectList, itemList, statusList, priorityList] =
				await Promise.all([
					api.listTrackerProjects(workspaceId),
					api.listWorkItems(workspaceId),
					api.listTrackerVocabularies(workspaceId, "status"),
					api.listTrackerVocabularies(workspaceId, "priority"),
				]);
			// Loads can answer out of order; an older list must not win.
			if (seq > loadSeqRef.current.installed) {
				loadSeqRef.current.installed = seq;
				setProjects((prev) => installProjects(prev, projectList));
			}
			installItems(itemList);
			setStatuses(sortStatusesByPosition(statusList));
			setPriorities(priorityList);
			setLoadSucceeded(true);
			recoveryBlockedItemKeysRef.current.clear();
			return true;
		} catch {
			setLoadError(true);
			setLoadSucceeded(false);
			showToast(
				"Couldn't load the tracker. Check your connection and try again.",
				"error",
			);
			return false;
		} finally {
			setLoading(false);
		}
	}, [workspaceId, showToast, beginItemsLoad]);

	useEffect(() => {
		void loadData();
	}, [loadData]);

	/**
	 * For a write the server refused: says why and reloads, so controls the
	 * person may no longer use disappear. False for any other failure.
	 */
	const showRefusal = async (err: unknown): Promise<boolean> => {
		const reason = refusalReason(err);
		if (reason === null) return false;
		showToast(reason, "error");
		await loadData();
		return true;
	};

	useLiveItemSubscription({
		workspaceId,
		subscribeTrackerEvents,
		subscribeCardEvents,
		itemsRef,
		updateItems,
		deletedKeysRef,
		hasPending,
		loadData,
		beginRead,
	});

	const project = useMemo(
		() =>
			projectId !== null
				? projects.find((candidate) => candidate.id === projectId)
				: undefined,
		[projects, projectId],
	);

	const projectItems = useMemo(
		() =>
			project ? items.filter((item) => item.projectId === project.id) : [],
		[items, project],
	);

	const itemsByPhase = useMemo(() => {
		const map = new Map<number | null, WorkItem[]>();
		for (const item of projectItems) {
			const key = item.phaseId ?? null;
			const bucket = map.get(key) ?? [];
			bucket.push(item);
			map.set(key, bucket);
		}
		for (const [key, bucket] of map) {
			map.set(key, sortByPosition(bucket));
		}
		return map;
	}, [projectItems]);

	const ctx = {
		workspaceId,
		itemsRef,
		recoveryBlockedItemKeysRef,
		updateItems,
		showToast,
		loadData,
	};
	const moveTask = useTaskPlanning(ctx, queue, deletedKeysRef);
	const editors = useProjectEditors(
		ctx,
		queue,
		statuses,
		priorities,
		projects,
		{ subscribeTrackerEvents, subscribeCardEvents, connectionRevision },
	);
	const reorderPhaseItems = async (
		phaseId: number | null,
		oldIndex: number,
		newIndex: number,
		itemKey: string,
	) => {
		if (workspaceId === null) return;
		const phaseItems = sortByPosition(
			projectItems.filter((item) => (item.phaseId ?? null) === phaseId),
		);
		const trackerItems = phaseItems.filter((item) => item.source !== "board");
		const movedItem = trackerItems[oldIndex];
		if (!movedItem) return;

		const reordered = arrayMove(trackerItems, oldIndex, newIndex);
		const neighbors = reorderNeighborBody(reordered, newIndex);
		const seq = (reorderSeqMapRef.current.get(itemKey) ?? 0) + 1;
		reorderSeqMapRef.current.set(itemKey, seq);
		const priorPosition = movedItem.position;
		const optimisticPosition = optimisticReorderPosition(reordered, newIndex);
		const release = trackWrite(itemKey);

		updateItems((prev) =>
			prev.map((item) =>
				item.key === itemKey ? { ...item, position: optimisticPosition } : item,
			),
		);

		try {
			const updated = await reorderWorkItem(workspaceId, movedItem, neighbors);
			if (seq === reorderSeqMapRef.current.get(itemKey)) {
				updateItems((prev) =>
					prev.map((item) =>
						item.key === updated.key
							? (mergeWritten(item, updated) ?? updated)
							: item,
					),
				);
			}
		} catch {
			if (seq === reorderSeqMapRef.current.get(itemKey)) {
				updateItems((prev) =>
					prev.map((item) =>
						item.key === itemKey ? { ...item, position: priorPosition } : item,
					),
				);
			}
			showToast(
				"Couldn't reorder the task. Check your connection and try again.",
				"error",
			);
		} finally {
			release();
		}
	};

	const rescheduleItem = (item: WorkItem, mode: DragMode, days: number) => {
		enqueue(item.key, () => reschedule(ctx, item, mode, days));
	};

	const updateProjectInState = (updated: TrackerProject) =>
		setProjects((prev) => replaceProject(prev, updated));
	const updatePhaseInState = (updated: TrackerPhase) =>
		setProjects((prev) => replacePhase(prev, updated));
	const appendPhaseInState = (created: TrackerPhase) =>
		setProjects((prev) => appendPhase(prev, created));

	return {
		statuses,
		priorities,
		loading,
		loadError,
		loadSucceeded,
		projects,
		project,
		projectItems,
		itemsByPhase,
		loadData,
		showRefusal,
		editors,
		reorderPhaseItems,
		moveTask,
		rescheduleItem,
		updateProjectInState,
		updatePhaseInState,
		appendPhaseInState,
	};
}

export type TrackerProjectData = ReturnType<typeof useTrackerProjectData>;
