import type {
	AppNotification,
	NotificationsResponse,
} from "./notificationTypes";

export type NotificationUpdate = (
	snapshot: NotificationsResponse,
) => NotificationsResponse;

export const emptyNotificationSnapshot: NotificationsResponse = {
	notifications: [],
	unreadCount: 0,
	nextCursor: null,
};

export function prependNotification(
	notification: AppNotification,
): NotificationUpdate {
	return (snapshot) => {
		if (snapshot.notifications.some(({ id }) => id === notification.id))
			return snapshot;
		return {
			...snapshot,
			notifications: [notification, ...snapshot.notifications],
			unreadCount: snapshot.unreadCount + Number(notification.readAt === null),
		};
	};
}

/** New content for a notification in the list; one that was read stays read. */
export function replaceNotification(next: AppNotification): NotificationUpdate {
	return (snapshot) => ({
		...snapshot,
		notifications: snapshot.notifications.map((n) =>
			n.id === next.id ? { ...next, readAt: n.readAt ?? next.readAt } : n,
		),
	});
}

export function readNotification(id: number): NotificationUpdate {
	const readAt = new Date().toISOString();
	return (snapshot) => {
		const target = snapshot.notifications.find(
			(n) => n.id === id && n.readAt === null,
		);
		if (!target) return snapshot;
		return {
			...snapshot,
			notifications: snapshot.notifications.map((n) =>
				n.id === id && n.readAt === null ? { ...n, readAt } : n,
			),
			unreadCount: target.sourceDeleted
				? snapshot.unreadCount
				: Math.max(0, snapshot.unreadCount - 1),
		};
	};
}

export function readAllNotifications(): NotificationUpdate {
	const now = Date.now();
	const readAt = new Date(now).toISOString();
	return (snapshot) => {
		const notifications = snapshot.notifications.map((n) =>
			n.readAt === null && Date.parse(n.createdAt) <= now
				? { ...n, readAt }
				: n,
		);
		return {
			...snapshot,
			notifications,
			unreadCount: notifications.filter((n) => n.readAt === null).length,
		};
	};
}
