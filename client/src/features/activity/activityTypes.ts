export interface AttachmentActivityPayload {
	attachmentId: number;
	mimeType: string;
	createdAt: string;
}

export interface ActivityEvent {
	id: number;
	type:
		| "create"
		| "update"
		| "move"
		| "delete"
		| "attachment_added"
		| "attachment_removed"
		| "comment_added"
		| "reorder"
		| "checklist_item_added"
		| "checklist_item_renamed"
		| "checklist_item_checked"
		| "checklist_item_unchecked"
		| "checklist_item_removed"
		| "linear_ticket_created"
		| "github_repo_connected"
		| "github_repo_disconnected";
	cardId: number | null;
	cardTitle: string | null;
	fromColumn: string | null;
	toColumn: string | null;
	actor: { username: string; displayName: string } | null;
	createdAt: string;
	payload?: AttachmentActivityPayload | null;
}
