import type { ApiRequest } from "../../shared/apiRequest";
import type { ChecklistItem } from "./checklistTypes";

const base = (workspaceId: number, cardId: number) =>
	`/workspaces/${workspaceId}/cards/${cardId}/checklist`;

export function createChecklistApi(request: ApiRequest) {
	return {
		listChecklistItems: (workspaceId: number, cardId: number) =>
			request<{ items: ChecklistItem[] }>(base(workspaceId, cardId)),

		addChecklistItem: (workspaceId: number, cardId: number, title: string) =>
			request<ChecklistItem>(
				base(workspaceId, cardId),
				{ method: "POST", body: JSON.stringify({ title }) },
				{ userInitiated: true, userAction: "submit" },
			),

		updateChecklistItem: (
			workspaceId: number,
			cardId: number,
			itemId: number,
			patch: { done?: boolean; title?: string },
		) =>
			request<ChecklistItem>(
				`${base(workspaceId, cardId)}/${itemId}`,
				{ method: "PATCH", body: JSON.stringify(patch) },
				{ userInitiated: true, userAction: "toggle" },
			),

		removeChecklistItem: (
			workspaceId: number,
			cardId: number,
			itemId: number,
		) =>
			request<void>(
				`${base(workspaceId, cardId)}/${itemId}`,
				{ method: "DELETE" },
				{ userInitiated: true, userAction: "delete" },
			),
	};
}
