import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../api";
import type { WorkspaceMember } from "../../types";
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
import type {
	TrackerEvent,
	TrackerProject,
	TrackerVocabulary,
	WorkItem,
} from "./trackerTypes";
import type { SubscribeLiveEvents } from "./useLiveItemSubscription";

export interface UseTrackerDetailDataOptions {
	workspaceId: number | null;
	routeKey: string | undefined;
	navigate: (to: string, options?: { replace?: boolean }) => void;
	refreshTrackerList: () => void;
	subscribeTrackerEvents?: SubscribeLiveEvents;
	/** `card.*` events, which arrive on their own registry. */
	subscribeCardEvents?: SubscribeLiveEvents;
}

/**
 * Owns the detail page's server copy, the editable draft built on it, the
 * changelog, and the rail catalogs. Live events reload or leave the page.
 */
export function useTrackerDetailData({
	workspaceId,
	routeKey,
	navigate,
	refreshTrackerList,
	subscribeTrackerEvents,
	subscribeCardEvents,
}: UseTrackerDetailDataOptions) {
	const [item, setItem] = useState<WorkItem | null>(null);
	const [events, setEvents] = useState<TrackerEvent[]>([]);
	const [statuses, setStatuses] = useState<TrackerVocabulary[]>([]);
	const [priorities, setPriorities] = useState<TrackerVocabulary[]>([]);
	const [labels, setLabels] = useState<TrackerVocabulary[]>([]);
	const [members, setMembers] = useState<WorkspaceMember[]>([]);
	const [projects, setProjects] = useState<TrackerProject[]>([]);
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

			if (seq !== loadSeqRef.current) return;

			if (loaded.canonicalKey && loaded.redirectFrom) {
				navigate(`/tracker/${loaded.canonicalKey}`, { replace: true });
				return;
			}

			applyItem(loaded);
			setEvents(changelog.events);
		} finally {
			if (seq === loadSeqRef.current) {
				setLoading(false);
			}
		}
	}, [workspaceId, applyItem, navigate, routeKey]);

	useEffect(() => {
		void loadItem();
	}, [loadItem]);

	// Vocabularies and members feed the property rail only — a failure there
	// hides the pickers rather than breaking the page.
	useEffect(() => {
		if (workspaceId === null) return;
		let cancelled = false;
		void (async () => {
			try {
				const [statusList, priorityList, labelList, memberList, projectList] =
					await Promise.all([
						api.listTrackerVocabularies(workspaceId, "status"),
						api.listTrackerVocabularies(workspaceId, "priority"),
						api.listTrackerVocabularies(workspaceId, "label"),
						api.getWorkspaceMembers(workspaceId),
						api.listTrackerProjects(workspaceId),
					]);
				if (cancelled) return;
				setStatuses(statusList);
				setPriorities(priorityList);
				setLabels(labelList);
				setMembers(memberList.members);
				setProjects(projectList);
			} catch {
				// Rail degrades to read-only.
			}
		})();
		return () => {
			cancelled = true;
		};
	}, [workspaceId]);

	useEffect(() => {
		if (!item) return;
		const onEvent = (event: LiveItemEvent) => {
			if (isParentEvent(event, item.parent)) {
				void loadItem();
				return;
			}
			if (!trackerEventKey(event, item.key, item.id, item.source)) return;

			if (event.type === "tracker.deleted") {
				refreshTrackerList();
				navigate("/tracker", { replace: true });
				return;
			}

			if (
				event.type === "tracker.updated" ||
				event.type === "card.updated" ||
				event.type === "card.moved" ||
				event.type === "card.reordered"
			) {
				void loadItem();
			}

			if (event.type === "card.deleted") {
				refreshTrackerList();
				navigate("/tracker", { replace: true });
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
		navigate,
		refreshTrackerList,
		loadItem,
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
		statuses,
		priorities,
		labels,
		members,
		projects,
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
		refreshChangelog,
	};
}

export type TrackerDetailData = ReturnType<typeof useTrackerDetailData>;
