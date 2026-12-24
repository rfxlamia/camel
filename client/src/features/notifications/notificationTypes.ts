export type AppNotificationType =
	| "card_assigned"
	| "due_date_changed"
	| "due_date_reminder"
	| "welcome"
	| "member_joined"
	| "system_alert"
	| "commented"
	| "mentioned"
	| "replied"
	| "sprint_changed"
	| "sprint_reminder"
	| "estimate_request"
	| "estimate_reminder";

export interface AppNotification {
	id: number;
	type: AppNotificationType;
	title: string;
	body: string | null;
	cardId: number | null;
	boardId?: number | null;
	actorId: number | null;
	/** Its Planning is what a notification about a sprint opens. */
	projectId?: number | null;
	/** The Task or Subtask that a request for an estimate opens. */
	taskKey?: string | null;
	readAt: string | null;
	sourceDeleted: boolean;
	createdAt: string;
}

export interface NotificationsResponse {
	notifications: AppNotification[];
	unreadCount: number;
	nextCursor: number | null;
}
