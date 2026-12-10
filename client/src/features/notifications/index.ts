import { createNotificationsApi } from "./notificationsApi";

// Load transport factories before UI re-exports, which can import the facade.
export { default as InboxDetailPane } from "./InboxDetailPane";
export {
	default as InboxFilterTab,
	INBOX_EMPTY_COPY,
	type InboxFilter,
	InboxFilterTabs,
	inboxFilterMatches,
	inboxTabId,
} from "./InboxFilterTabs";
export { default as InboxNotificationItem } from "./InboxNotificationItem";
export { default as InboxSkeleton } from "./InboxSkeleton";
export { groupInboxByDay, isSimpleInboxNotice } from "./inboxFormatting";
export { default as NotificationBellPopover } from "./NotificationBellPopover";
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
