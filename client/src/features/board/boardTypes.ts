import type { AttachmentActivityPayload } from "../activity";
import type { User } from "../auth";
import type { TrackerVocabulary, WorkItem } from "../tracker";

export interface CardAssignee {
	id: number;
	username: string;
	displayName: string;
}

export interface CardAttachment {
	id: number;
	thumbnailUrl: string;
	originalUrl: string;
	downloadUrl: string;
	mimeType: string;
	createdAt: string;
}

export interface Card
	extends Omit<WorkItem, "key" | "status" | "priority" | "labels"> {
	key?: string | null;
	columnId: number;
	position: number;
	startedAt: string | null;
	doneAt: string | null;
	dueDate: string | null;
	status?: TrackerVocabulary | null;
	priority?: TrackerVocabulary | null;
	labels?: TrackerVocabulary[];
	projectName?: string | null;
	phaseName?: string | null;
	attachments?: CardAttachment[];
	commentCount?: number;
	/** The board's preview of the newest comments, oldest first (#271). */
	recentComments?: CardCommentPreview[];
	checklist?: { done: number; total: number };
	workspaceId?: number;
}

/** A comment as the board shows it on a card (see the server's previews). */
export interface CardCommentPreview {
	id: number;
	/** The start of the body; `truncated` says whether it was cut. */
	body: string;
	truncated: boolean;
	imageCount: number;
	/** null when the author's account was deleted. */
	author: { id: number; username: string | null; displayName: string } | null;
	createdAt: string;
}

export type BoardEventType =
	| "card.created"
	| "card.updated"
	| "card.moved"
	| "card.reordered"
	| "card.deleted"
	| "attachment.added"
	| "attachment.removed"
	| "column.created"
	| "column.updated"
	| "column.deleted"
	| "presence.changed"
	| "settings.updated"
	| "membership.removed"
	| "membership.role_changed"
	| "agent.board.generating"
	| "agent.board.ready"
	| "agent.board.failed"
	| "agent.card.started"
	| "agent.card.token"
	| "agent.card.done"
	| "agent.card.failed"
	| "agent.card.thinking"
	| "agent.tool.started"
	| "agent.tool.result"
	| "agent.tool.failed"
	| "ticket_intake.submit_result"
	| "tracker.created"
	| "tracker.updated"
	| "tracker.deleted"
	| "tracker.vocabulary.created"
	| "tracker.project.created"
	| "tracker.project.updated"
	| "tracker.project.deleted"
	| "tracker.project.archived"
	| "tracker.project.unarchived"
	| "tracker.project.restored"
	| "tracker.phase.created"
	| "tracker.phase.updated"
	| "tracker.phase.deleted"
	| "focus_session.updated"
	| "comment.created";

export interface BoardEvent {
	type: BoardEventType;
	actor: User;
	cardId?: number;
	at: string;
	payload?: AttachmentActivityPayload;
}

/** A Board column's configured status role (#284); Done uses `isDone`. */
export type ColumnStatusRole = "backlog" | "todo" | "in_progress";

/** Fields a column settings save may change (PATCH /columns/:id). */
export interface ColumnPatch {
	title?: string;
	wipLimit?: number | null;
	policy?: string;
	isDone?: boolean;
	isSignable?: boolean;
	signableAssigneeId?: number | null;
	color?: string | null;
	statusRole?: ColumnStatusRole;
}

export interface Column {
	id: number;
	title: string;
	position: number;
	wipLimit: number | null;
	policy: string;
	isDone: boolean;
	isSignable: boolean;
	signableAssigneeId: number | null;
	color: string | null;
	statusRole: ColumnStatusRole;
	/** The project whose own column this is, else null or absent (#472). */
	projectId?: number | null;
	/** Its Subtasks, also while the Board does not show them (#476). */
	subtaskCount?: number;
	cards: Card[];
}

/** An own column of a customized project, as the workspace Board needs it. */
export type GuestColumn = Pick<
	Column,
	"id" | "title" | "position" | "isDone" | "statusRole"
> & { projectId: number; color?: string | null };

export interface Board {
	columns: Column[];
	/** Cards of customized projects, in none of `columns`; workspace Board only. */
	guests?: Card[];
	guestColumns?: GuestColumn[];
	/** The projects that have columns of their own (#472). */
	ownWorkflowProjectIds?: number[];
}

export interface FlowMetrics {
	throughput: number;
	avgLeadTimeMs: number | null;
	avgCycleTimeMs: number | null;
	wipCount: number;
}

export interface MetricsHistoryBucket {
	weekStart: string;
	throughput: number;
	avgLeadTimeMs: number | null;
	avgCycleTimeMs: number | null;
	wipCount: number;
}
