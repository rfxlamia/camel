import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../api";
import { ApiError } from "../../shared/apiRequest";
import type { AppNotification, AppNotificationType } from "../../types";
import {
	emptyNotificationSnapshot,
	type NotificationUpdate,
	prependNotification,
	readAllNotifications,
	readNotification,
	replaceNotification,
} from "./notificationSnapshot";

const PAGE_SIZE = 50;

function normalizeNotification(raw: Record<string, unknown>): AppNotification {
	return {
		id: Number(raw.id),
		type: raw.type as AppNotificationType,
		title: String(raw.title),
		body: (raw.body as string | null) ?? null,
		cardId: (raw.cardId ?? raw.card_id ?? null) as number | null,
		boardId: (raw.boardId ?? raw.board_id ?? null) as number | null,
		actorId: (raw.actorId ?? raw.actor_id ?? null) as number | null,
		projectId: (raw.projectId ?? raw.project_id ?? null) as number | null,
		taskKey: (raw.taskKey ?? raw.task_key ?? null) as string | null,
		readAt: (raw.readAt ?? raw.read_at ?? null) as string | null,
		sourceDeleted: Boolean(raw.sourceDeleted ?? raw.source_deleted ?? false),
		createdAt: String(raw.createdAt ?? raw.created_at),
	};
}

export interface UseNotificationsResult {
	notifications: AppNotification[];
	unreadCount: number;
	loading: boolean;
	loadingMore: boolean;
	loadError: boolean;
	loadMoreError: boolean;
	hasMore: boolean;
	retry: () => void;
	loadMore: () => Promise<void>;
	markAsRead: (id: number) => Promise<void>;
	markCardAsRead: (cardId: number) => Promise<boolean>;
	markAllAsRead: () => Promise<void>;
	subscribeCreated: (
		listener: (event: { cardId: number | null; type: string }) => void,
	) => () => void;
}

export function useNotifications(
	workspaceId: number | null,
): UseNotificationsResult {
	const [snapshot, setSnapshot] = useState(emptyNotificationSnapshot);
	const [loading, setLoading] = useState(false);
	const [loadingMore, setLoadingMore] = useState(false);
	const [loadError, setLoadError] = useState(false);
	const [loadMoreError, setLoadMoreError] = useState(false);
	const [retryCount, setRetryCount] = useState(0);
	const workspaceRequest = useRef<symbol | null>(null);
	const activeWorkspace = useRef(workspaceId);
	activeWorkspace.current = workspaceId;
	const pageRequest = useRef<symbol | null>(null);
	const pendingUpdates = useRef<NotificationUpdate[] | null>(null);
	const createdListeners = useRef(
		new Set<(event: { cardId: number | null; type: string }) => void>(),
	);
	const retry = useCallback(() => setRetryCount((count) => count + 1), []);
	const subscribeCreated = useCallback(
		(listener: (event: { cardId: number | null; type: string }) => void) => {
			createdListeners.current.add(listener);
			return () => createdListeners.current.delete(listener);
		},
		[],
	);

	const applyUpdate = useCallback((update: NotificationUpdate) => {
		pendingUpdates.current?.push(update);
		setSnapshot(update);
	}, []);

	const markAsRead = useCallback(
		async (id: number) => {
			const scope = workspaceRequest.current;
			if (workspaceId === null || scope === null) return;

			applyUpdate(readNotification(id));
			try {
				await api.markNotificationAsRead(workspaceId, id);
			} catch (error) {
				if (
					workspaceRequest.current === scope &&
					!(error instanceof ApiError && error.status === 404)
				)
					retry();
			}
		},
		[workspaceId, applyUpdate, retry],
	);

	const markCardAsRead = useCallback(
		async (cardId: number) => {
			const scope = workspaceRequest.current;
			if (workspaceId === null || scope === null) return false;
			try {
				const result = await api.markCardNotificationsAsRead(
					workspaceId,
					cardId,
				);
				if (
					workspaceRequest.current === scope &&
					activeWorkspace.current === workspaceId
				) {
					const ids = new Set(result.markedIds);
					const readAt = new Date().toISOString();
					applyUpdate((snapshot) => ({
						...snapshot,
						notifications: snapshot.notifications.map((notification) =>
							ids.has(notification.id)
								? { ...notification, readAt }
								: notification,
						),
						unreadCount: result.unreadCount,
					}));
				}
				return true;
			} catch {
				return false;
			}
		},
		[workspaceId, applyUpdate],
	);

	const markAllAsRead = useCallback(async () => {
		const scope = workspaceRequest.current;
		if (workspaceId === null || scope === null) return;

		applyUpdate(readAllNotifications());
		try {
			await api.markAllNotificationsAsRead(workspaceId);
		} catch {
			if (workspaceRequest.current === scope) retry();
		}
	}, [workspaceId, applyUpdate, retry]);

	const { nextCursor } = snapshot;
	const loadMore = useCallback(async () => {
		if (
			workspaceId === null ||
			nextCursor === null ||
			pageRequest.current ||
			pendingUpdates.current
		)
			return;

		const request = Symbol();
		pageRequest.current = request;
		setLoadingMore(true);
		setLoadMoreError(false);
		try {
			const data = await api.getNotifications(workspaceId, {
				cursor: nextCursor,
				limit: PAGE_SIZE,
			});
			if (pageRequest.current !== request) return;
			setSnapshot((previous) => {
				const seen = new Set(previous.notifications.map(({ id }) => id));
				const appended = data.notifications.filter(({ id }) => !seen.has(id));
				return {
					...previous,
					notifications: [...previous.notifications, ...appended],
					nextCursor: data.nextCursor,
				};
			});
		} catch {
			if (pageRequest.current === request) setLoadMoreError(true);
		} finally {
			if (pageRequest.current === request) {
				pageRequest.current = null;
				setLoadingMore(false);
			}
		}
	}, [workspaceId, nextCursor]);

	useEffect(() => {
		setSnapshot(emptyNotificationSnapshot);
		setLoadingMore(false);
		setLoadMoreError(false);
		setLoadError(false);
		if (workspaceId === null) return;

		workspaceRequest.current = Symbol();
		const stream = new EventSource(
			`/api/workspaces/${workspaceId}/notifications/stream`,
			{ withCredentials: true },
		);

		const onCreated = (event: MessageEvent) => {
			try {
				const raw = JSON.parse(event.data as string) as Record<string, unknown>;
				const notification = normalizeNotification(raw);
				applyUpdate(prependNotification(notification));
				for (const listener of createdListeners.current) {
					try {
						listener({ cardId: notification.cardId, type: notification.type });
					} catch {
						// Listener failures must not interrupt other subscribers.
					}
				}
			} catch {
				// Ignore malformed SSE payloads.
			}
		};
		const onUpdated = (event: MessageEvent) => {
			try {
				const raw = JSON.parse(event.data as string) as Record<string, unknown>;
				applyUpdate(replaceNotification(normalizeNotification(raw)));
			} catch {
				// Ignore malformed SSE payloads.
			}
		};
		const onRead = (event: MessageEvent) => {
			try {
				const { id } = JSON.parse(event.data as string) as { id: number };
				applyUpdate(readNotification(id));
			} catch {
				// Ignore malformed SSE payloads.
			}
		};
		const onReadAll = () => applyUpdate(readAllNotifications());

		stream.addEventListener("notification.created", onCreated);
		stream.addEventListener("notification.updated", onUpdated);
		stream.addEventListener("notification.read", onRead);
		stream.addEventListener("notifications.read-all", onReadAll);
		return () => {
			workspaceRequest.current = null;
			pageRequest.current = null;
			stream.removeEventListener("notification.created", onCreated);
			stream.removeEventListener("notification.updated", onUpdated);
			stream.removeEventListener("notification.read", onRead);
			stream.removeEventListener("notifications.read-all", onReadAll);
			stream.close();
		};
	}, [workspaceId, applyUpdate]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: retryCount reruns this request on demand.
	useEffect(() => {
		setLoading(workspaceId !== null);
		if (workspaceId === null) return;
		pageRequest.current = null;
		setLoadingMore(false);
		setLoadMoreError(false);

		let active = true;
		// The stream stays connected while we fetch a snapshot that can predate events.
		const updates: NotificationUpdate[] = [];
		pendingUpdates.current = updates;
		void api
			.getNotifications(workspaceId, { limit: PAGE_SIZE })
			.then((data) => {
				if (!active) return;
				pendingUpdates.current = null;
				setSnapshot(updates.reduce((state, update) => update(state), data));
				setLoadError(false);
			})
			.catch(() => {
				if (active) setLoadError(true);
			})
			.finally(() => {
				if (!active) return;
				pendingUpdates.current = null;
				setLoading(false);
			});
		return () => {
			active = false;
			pendingUpdates.current = null;
		};
	}, [workspaceId, retryCount]);

	return {
		notifications: snapshot.notifications,
		unreadCount: snapshot.unreadCount,
		loading,
		loadingMore,
		loadError,
		loadMoreError,
		hasMore: nextCursor !== null,
		retry,
		loadMore,
		markAsRead,
		markCardAsRead,
		markAllAsRead,
		subscribeCreated,
	};
}
