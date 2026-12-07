import { createNotificationsApi } from "./notificationsApi";

// Load transport factories before UI re-exports, which can import the facade.
export { default as InboxDetailPane } from "./InboxDetailPane";
export {
	default as InboxFilterTab,
	type InboxFilter,
	InboxFilterTabs,
	inboxTabId,
} from "./InboxFilterTabs";
export { default as InboxNotificationItem } from "./InboxNotificationItem";
export { default as InboxSkeleton } from "./InboxSkeleton";
export {
	NotificationsProvider,
	useNotificationsContext,
} from "./NotificationsContext";
export type {
	AppNotification,
	AppNotificationType,
	NotificationsResponse,
} from "./notificationTypes";
export { createNotificationsApi };
