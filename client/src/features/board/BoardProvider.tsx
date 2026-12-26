import {
	type ReactNode,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import { ApiError, api } from "../../api";
import { refusalMessage } from "../../shared/apiRequest";
import { writeWithCardVersion } from "../../shared/cardVersionRegistry";
import { useShowToast } from "../../shared/ToastContext";
import type { TicketIntakeResultEvent } from "../../shared/useTicketIntakeChat";
import { useWorkspace } from "../../shared/WorkspaceContext";
import { followUpWorkItem } from "../../shared/workItemMutations";
import { trashWorkItem } from "../../shared/workItemTrash";
import { shouldClearOnWorkspaceChange } from "../../shared/workspaceReset";
import type {
	ActivityEvent,
	AgentEvent,
	Column,
	FlowMetrics,
} from "../../types";
import { BoardContext, type SaveCardResult } from "./boardContextDefinition";
import { useBoardEventStream } from "./useBoardEventStream";
import { useBoardSubscriptions } from "./useBoardSubscriptions";
import { useBoardSubtaskSetting } from "./useBoardSubtaskSetting";

const REFRESH_DEBOUNCE_MS = 150;

export function BoardProvider({ children }: { children: ReactNode }) {
	const showToast = useShowToast();
	const {
		user,
		activeWorkspaceId,
		workspaces,
		switchWorkspace,
		reloadWorkspaces,
		refreshSettings,
		signOutLocally,
	} = useWorkspace();

	const { showSubtasks, showSubtasksRef, saveShowSubtasks } =
		useBoardSubtaskSetting(activeWorkspaceId);
	const [columns, setColumns] = useState<Column[] | null>(null);
	const [metrics, setMetrics] = useState<FlowMetrics | null>(null);
	const [activity, setActivity] = useState<ActivityEvent[]>([]);
	const [loadError, setLoadError] = useState(false);
	const [refreshTick, setRefreshTick] = useState(0);
	const [listRefreshTick, setListRefreshTick] = useState(0);
	const [connectionRevision, setConnectionRevision] = useState(0);
	const [agentEvents, setAgentEvents] = useState<AgentEvent[]>([]);
	const [ticketIntakeEvents, setTicketIntakeEvents] = useState<
		TicketIntakeResultEvent[]
	>([]);
	const [boardWorkspaceId, setBoardWorkspaceId] = useState(activeWorkspaceId);
	const {
		trackerEventRegistry,
		focusEventRegistry,
		cardEventRegistry,
		membershipEventRegistry,
		...subscriptions
	} = useBoardSubscriptions();
	const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
	const trackerListRefreshRef = useRef<(() => void) | null>(null);
	const prevWorkspaceIdRef = useRef<number | null>(null);
	const activeWorkspaceIdRef = useRef(activeWorkspaceId);
	activeWorkspaceIdRef.current = activeWorkspaceId;
	const workspacesRef = useRef(workspaces);
	workspacesRef.current = workspaces;

	// Render-phase reset: never paint new workspace id with stale board data.
	if (boardWorkspaceId !== activeWorkspaceId) {
		setBoardWorkspaceId(activeWorkspaceId);
		setColumns(null);
		setMetrics(null);
		setActivity([]);
		setLoadError(false);
	}

	// Clear stale live agent events when switching workspaces (EC3).
	useEffect(() => {
		if (
			shouldClearOnWorkspaceChange(
				prevWorkspaceIdRef.current,
				activeWorkspaceId,
			)
		) {
			setAgentEvents([]);
			setTicketIntakeEvents([]);
		}
		prevWorkspaceIdRef.current = activeWorkspaceId;
	}, [activeWorkspaceId]);

	const registerRefreshTrackerList = useCallback((fn: (() => void) | null) => {
		trackerListRefreshRef.current = fn;
	}, []);

	const refreshTrackerList = useCallback(() => {
		trackerListRefreshRef.current?.();
	}, []);

	const clearAgentEvents = useCallback(() => setAgentEvents([]), []);

	const clearFollowUpAgentEvents = useCallback(
		() =>
			setAgentEvents((prev) =>
				prev.filter((e) => e.columnSlug !== "__notfirst__"),
			),
		[],
	);

	const refresh = useCallback(
		async (fromEvent = false) => {
			const workspaceId = activeWorkspaceId;
			if (workspaceId === null) return;
			const subtasks = showSubtasksRef.current;
			// Drop an answer for a workspace we left, or for the other Subtask
			// setting: changing either starts a refresh of its own.
			const isStale = () =>
				activeWorkspaceIdRef.current !== workspaceId ||
				showSubtasksRef.current !== subtasks;
			try {
				const [board, m, a] = await Promise.all([
					api.getBoard(workspaceId, { subtasks }),
					api.getMetrics(workspaceId),
					api.getActivity(workspaceId),
				]);
				if (isStale()) return;
				setColumns(board.columns);
				setMetrics(m);
				setActivity(a.events);
				setLoadError(false);
				setRefreshTick((t) => t + 1);
				if (fromEvent !== true) setListRefreshTick((t) => t + 1);
			} catch (err) {
				if (isStale()) return;
				if (err instanceof ApiError && err.status === 401) {
					signOutLocally();
					return;
				}
				setLoadError(true);
			}
		},
		[activeWorkspaceId, showSubtasksRef, signOutLocally],
	);

	// Stable ref so the debounced callback always calls the latest refresh.
	const refreshRef = useRef(refresh);
	refreshRef.current = refresh;

	/** Trailing debounce: coalesces burst SSE events into a single refresh.
	 *  Uses a stable empty-deps callback + ref pattern. */
	const scheduleRefresh = useCallback(() => {
		if (refreshTimer.current) clearTimeout(refreshTimer.current);
		refreshTimer.current = setTimeout(() => {
			refreshTimer.current = null;
			void refreshRef.current(true);
		}, REFRESH_DEBOUNCE_MS);
	}, []);

	const cancelScheduledRefresh = useCallback(() => {
		if (refreshTimer.current) {
			clearTimeout(refreshTimer.current);
			refreshTimer.current = null;
		}
	}, []);

	useBoardEventStream({
		activeWorkspaceId,
		cardEventRegistry,
		focusEventRegistry,
		membershipEventRegistry,
		refresh,
		refreshSettings,
		refreshTimer,
		reloadWorkspaces,
		scheduleRefresh,
		setAgentEvents,
		setConnectionRevision,
		setTicketIntakeEvents,
		showToast,
		switchWorkspace,
		trackerEventRegistry,
		userId: user.id,
		workspacesRef,
	});

	const saveCard = useCallback(
		async (
			id: number,
			patch: {
				title?: string;
				description?: string;
				assigneeIds?: number[];
				dueDate?: string | null;
				startDate?: string | null;
				priorityId?: number | null;
				labelIds?: number[];
				projectId?: number | null;
				phaseId?: number | null;
				version?: number;
			},
		): Promise<SaveCardResult> => {
			if (activeWorkspaceId === null) return "error";
			const current = columns
				?.flatMap((col) => col.cards)
				.find((c) => c.id === id);
			try {
				// Moved past this client's own writes only (see the registry).
				await writeWithCardVersion(id, patch.version ?? current?.version, (v) =>
					api.updateCard(activeWorkspaceId, id, { ...patch, version: v }),
				);
				cancelScheduledRefresh();
				await refresh();
				return "saved";
			} catch (err) {
				if (err instanceof ApiError && err.code === "version_conflict") {
					showToast(
						"Someone else updated this card first — board refreshed.",
						"warning",
					);
					cancelScheduledRefresh();
					await refresh();
					return "conflict";
				}
				// A 400 carries the server's reason, e.g. a due date before the start.
				showToast(
					refusalMessage(err) ??
						(err instanceof ApiError && err.status === 400
							? err.message
							: "Couldn't save the card. Check your connection and try again."),
					"error",
				);
				return "error";
			}
		},
		[activeWorkspaceId, columns, refresh, showToast, cancelScheduledRefresh],
	);

	const deleteCard = useCallback(
		async (id: number) => {
			if (activeWorkspaceId === null) return;
			const current = columns
				?.flatMap((col) => col.cards)
				.find((c) => c.id === id);
			// Asks about Subtasks; a card out of view has none to ask about (#557).
			if (current?.key) {
				await trashWorkItem(activeWorkspaceId, current.key, current.version);
			} else await api.deleteCard(activeWorkspaceId, id, current?.version);
			followUpWorkItem(activeWorkspaceId, current, null);
			cancelScheduledRefresh();
			await refresh();
		},
		[activeWorkspaceId, columns, refresh, cancelScheduledRefresh],
	);

	const setShowSubtasks = useCallback(
		(show: boolean) => {
			saveShowSubtasks(show);
			cancelScheduledRefresh();
			void refresh();
		},
		[saveShowSubtasks, cancelScheduledRefresh, refresh],
	);

	return (
		<BoardContext.Provider
			value={{
				columns,
				setColumns,
				showSubtasks,
				setShowSubtasks,
				metrics,
				activity,
				loadError,
				refreshTick,
				listRefreshTick,
				refresh,
				cancelScheduledRefresh,
				saveCard,
				deleteCard,
				agentEvents,
				connectionRevision,
				clearAgentEvents,
				clearFollowUpAgentEvents,
				ticketIntakeEvents,
				...subscriptions,
				refreshTrackerList,
				registerRefreshTrackerList,
			}}
		>
			{children}
		</BoardContext.Provider>
	);
}
