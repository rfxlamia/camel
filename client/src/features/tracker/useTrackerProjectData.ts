import { arrayMove } from "@dnd-kit/sortable";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DragMode } from "../../shared/gantt/ganttDates";
import type { ShowToast } from "../../shared/ToastContext";
import { sortStatusesByPosition } from "../../shared/trackerUtils";
import { reorderWorkItem } from "../../shared/workItemMutations";
import { loadProjectPage } from "./loadProjectPage";
import { refusalReason } from "./projectSaveError";
import { rescheduleItem as reschedule } from "./timelineReschedule";
import { mergeWritten } from "./trackerItemPatch";
import {
	groupByPhase,
	optimisticReorderPosition,
	reorderNeighborBody,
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
import { useReconnect } from "./useReconnect";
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

type LoadedPage = { id?: number | null; archived?: TrackerProject };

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
	/** What was loaded, with the project while it is archived (#564). */
	const [page, setPage] = useState<LoadedPage>({});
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

	/** A background load leaves the page as it is when it fails or is overtaken. */
	const load = useCallback(
		async (background: boolean): Promise<boolean> => {
			if (workspaceId === null) return false;
			if (!background) {
				setLoading(true);
				setLoadError(false);
			}
			const installItems = beginItemsLoad();
			const seq = ++loadSeqRef.current.started;
			const skip = () => background && seq < loadSeqRef.current.started;
			try {
				const loaded = await loadProjectPage(workspaceId, projectId);
				if (skip()) return false;
				// Loads can answer out of order; an older list must not win.
				if (seq > loadSeqRef.current.installed) {
					loadSeqRef.current.installed = seq;
					setProjects((prev) => installProjects(prev, loaded.projects));
					setPage({ id: projectId, archived: loaded.archived });
				}
				installItems(loaded.items);
				setStatuses(sortStatusesByPosition(loaded.statuses));
				setPriorities(loaded.priorities);
				if (background) setLoadError(false);
				setLoadSucceeded(true);
				recoveryBlockedItemKeysRef.current.clear();
				return true;
			} catch {
				if (skip()) return false;
				if (!background) {
					setLoadError(true);
					setLoadSucceeded(false);
				}
				showToast(
					"Couldn't load the tracker. Check your connection and try again.",
					"error",
				);
				return false;
			} finally {
				if (!background) setLoading(false);
			}
		},
		[workspaceId, projectId, showToast, beginItemsLoad],
	);
	/** The newest load that is not a background one; null after unmount. */
	const lastLoadRef = useRef<Promise<boolean> | null>(null);
	const loadData = useCallback(() => {
		lastLoadRef.current = load(false);
		return lastLoadRef.current;
	}, [load]);
	useEffect(() => {
		void loadData();
		return () => {
			lastLoadRef.current = null;
		};
	}, [loadData]);

	// A running load would lose its list, so wait. A newer one brings everything.
	useReconnect(connectionRevision, async () => {
		const last = lastLoadRef.current;
		await last;
		if (last && last === lastLoadRef.current) await load(true);
	});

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

	const itemsByPhase = useMemo(
		() => groupByPhase(projectItems),
		[projectItems],
	);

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
		const trackerItems = (itemsByPhase.get(phaseId) ?? []).filter(
			(item) => item.source !== "board",
		);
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
		loadSucceeded: loadSucceeded && (!!project || page.id === projectId),
		projects,
		project,
		archived: page.id === projectId ? page.archived : undefined,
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
