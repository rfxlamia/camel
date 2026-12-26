import type { ApiRequest } from "../../shared/apiRequest";
import type { ChecklistItem } from "./checklistTypes";

/** Checklist writes bump the card's version and return the new one. */
interface CardVersionReply {
	cardVersion: number;
}

const base = (workspaceId: number, cardId: number) =>
	`/workspaces/${workspaceId}/cards/${cardId}/checklist`;

export function createChecklistApi(request: ApiRequest) {
	return {
		listChecklistItems: (workspaceId: number, cardId: number) =>
			request<{
				items: ChecklistItem[];
				cardVersion: number;
				projectArchived?: boolean;
			}>(base(workspaceId, cardId)),

		addChecklistItem: (
			workspaceId: number,
			cardId: number,
			title: string,
			version: number,
		) =>
			request<ChecklistItem & CardVersionReply>(
				base(workspaceId, cardId),
				{ method: "POST", body: JSON.stringify({ title, version }) },
				{ userInitiated: true, userAction: "submit" },
			),

		updateChecklistItem: (
			workspaceId: number,
			cardId: number,
			itemId: number,
			patch: { done?: boolean; title?: string },
			version: number,
		) =>
			request<ChecklistItem & CardVersionReply>(
				`${base(workspaceId, cardId)}/${itemId}`,
				{ method: "PATCH", body: JSON.stringify({ ...patch, version }) },
				{ userInitiated: true, userAction: "toggle" },
			),

		removeChecklistItem: (
			workspaceId: number,
			cardId: number,
			itemId: number,
			version: number,
		) =>
			request<CardVersionReply>(
				`${base(workspaceId, cardId)}/${itemId}`,
				{ method: "DELETE", body: JSON.stringify({ version }) },
				{ userInitiated: true, userAction: "delete" },
			),
	};
}
