import { arrayMove } from "@dnd-kit/sortable";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, api } from "../../api";
import type { DragMode } from "../../shared/gantt/ganttDates";
import type { ShowToast } from "../../shared/ToastContext";
import { sortStatusesByPosition } from "../../shared/trackerUtils";
import {
	reorderWorkItem,
	updateWorkItemStatus,
} from "../../shared/workItemMutations";
import { rescheduleItem as reschedule } from "./timelineReschedule";
import {
	optimisticReorderPosition,
	reorderNeighborBody,
	sortByPosition,
} from "./trackerProjectOrdering";
import {
	appendPhase,
	replacePhase,
	replaceProject,
} from "./trackerProjectState";
import type {
	TrackerPhase,
	TrackerProject,
	TrackerVocabulary,
	WorkItem,
} from "./trackerTypes";
import { useTrackerProjectItems } from "./useTrackerProjectItems";

const RELOAD_EVENTS = new Set([
	"tracker.project.created",
	"tracker.project.updated",
	"tracker.project.deleted",
	"tracker.phase.created",
	"tracker.phase.updated",
	"tracker.phase.deleted",
	"tracker.created",
	"tracker.updated",
	"tracker.deleted",
	"card.created",
	"card.updated",
	"card.moved",
	"card.reordered",
	"card.deleted",
]);

export interface UseTrackerProjectDataOptions {
	workspaceId: number | null;
	/** Route project id; `null` when the URL param is not a positive integer. */
	projectId: number | null;
	showToast: ShowToast;
	subscribeTrackerEvents?: (
		handler: (event: { type: string }) => void,
	) => () => void;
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
}: UseTrackerProjectDataOptions) {
	const [projects, setProjects] = useState<TrackerProject[]>([]);
	const [statuses, setStatuses] = useState<TrackerVocabulary[]>([]);
	const [priorities, setPriorities] = useState<TrackerVocabulary[]>([]);
	const [loading, setLoading] = useState(true);
	const [loadError, setLoadError] = useState(false);
	const [loadSucceeded, setLoadSucceeded] = useState(false);
	const reorderSeqMapRef = useRef<Map<string, number>>(new Map());

	const { items, itemsRef, updateItems, beginItemsLoad, enqueue } =
		useTrackerProjectItems();
	const recoveryBlockedItemKeysRef = useRef(new Set<string>());

	const loadData = useCallback(async (): Promise<boolean> => {
		if (workspaceId === null) return false;
		setLoading(true);
		setLoadError(false);
		const installItems = beginItemsLoad();
		try {
			const [projectList, itemList, statusList, priorityList] =
				await Promise.all([
					api.listTrackerProjects(workspaceId),
					api.listWorkItems(workspaceId),
					api.listTrackerVocabularies(workspaceId, "status"),
					api.listTrackerVocabularies(workspaceId, "priority"),
				]);
			setProjects(projectList);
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

	useEffect(() => {
		if (!subscribeTrackerEvents) return;
		return subscribeTrackerEvents((event) => {
			if (RELOAD_EVENTS.has(event.type)) {
				void loadData();
			}
		});
	}, [subscribeTrackerEvents, loadData]);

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

	const changeStatus = async (item: WorkItem, statusId: number) => {
		if (workspaceId === null || statusId === item.status.id) return;
		const nextStatus = statuses.find((s) => s.id === statusId);
		if (!nextStatus) return;

		const priorStatus = item.status;
		updateItems((prev) =>
			prev.map((it) =>
				it.key === item.key ? { ...it, status: nextStatus } : it,
			),
		);
		try {
			const updated = await updateWorkItemStatus(
				workspaceId,
				item,
				statusId,
				item.version,
			);
			updateItems((prev) =>
				prev.map((it) => (it.key === updated.key ? updated : it)),
			);
		} catch (err) {
			updateItems((prev) =>
				prev.map((it) =>
					it.key === item.key ? { ...it, status: priorStatus } : it,
				),
			);
			if (err instanceof ApiError && err.code === "version_conflict") {
				showToast(
					"Someone else updated this item first — refreshed.",
					"warning",
				);
				await loadData();
			} else {
				showToast(
					"Couldn't change the status. Check your connection and try again.",
					"error",
				);
			}
		}
	};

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

		updateItems((prev) =>
			prev.map((item) =>
				item.key === itemKey ? { ...item, position: optimisticPosition } : item,
			),
		);

		try {
			const updated = await reorderWorkItem(workspaceId, movedItem, neighbors);
			if (seq === reorderSeqMapRef.current.get(itemKey)) {
				updateItems((prev) =>
					prev.map((item) => (item.key === updated.key ? updated : item)),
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
		}
	};

	const rescheduleItem = (item: WorkItem, mode: DragMode, days: number) => {
		const ctx = {
			workspaceId,
			itemsRef,
			recoveryBlockedItemKeysRef,
			showToast,
		};
		enqueue(item.key, () =>
			reschedule({ ...ctx, updateItems, loadData }, item, mode, days),
		);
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
		project,
		projectItems,
		itemsByPhase,
		loadData,
		changeStatus,
		reorderPhaseItems,
		rescheduleItem,
		updateProjectInState,
		updatePhaseInState,
		appendPhaseInState,
	};
}

export type TrackerProjectData = ReturnType<typeof useTrackerProjectData>;
