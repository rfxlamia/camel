import type { ApiRequest } from "../../shared/apiRequest";
import type { CardComment } from "./commentTypes";

export function createCommentsApi(request: ApiRequest) {
	return {
		listCardComments: (workspaceId: number, cardId: number) =>
			request<{ comments: CardComment[] }>(
				`/workspaces/${workspaceId}/cards/${cardId}/comments`,
			),

		createCardComment: (workspaceId: number, cardId: number, body: string) =>
			request<CardComment>(
				`/workspaces/${workspaceId}/cards/${cardId}/comments`,
				{ method: "POST", body: JSON.stringify({ body }) },
				{ userInitiated: true, userAction: "submit" },
			),
	};
}
