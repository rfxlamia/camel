import type { ApiRequest } from "../../shared/apiRequest";
import type { CardComment } from "./commentTypes";

export function createCommentsApi(request: ApiRequest) {
	return {
		listCardComments: (workspaceId: number, cardId: number) =>
			request<{ comments: CardComment[]; projectArchived?: boolean }>(
				`/workspaces/${workspaceId}/cards/${cardId}/comments`,
			),

		createCardComment: (
			workspaceId: number,
			cardId: number,
			body: string,
			attachmentIds: number[] = [],
		) =>
			request<CardComment>(
				`/workspaces/${workspaceId}/cards/${cardId}/comments`,
				{
					method: "POST",
					body: JSON.stringify(
						attachmentIds.length > 0 ? { body, attachmentIds } : { body },
					),
				},
				{ userInitiated: true, userAction: "submit" },
			),
	};
}
