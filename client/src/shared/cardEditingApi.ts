import { createApiRequest } from "./apiRequest";
export interface CardEditor {
	cardId: number;
	userId: number;
	displayName: string;
	expiresAt: string;
}
const request = createApiRequest();
export const cardEditingApi = {
	get: (workspaceId: number, signal: AbortSignal) =>
		request<CardEditor[]>(`/workspaces/${workspaceId}/presence/editing`, {
			signal,
		}),
	set: (
		workspaceId: number,
		cardId: number,
		sessionId: string,
		editing: boolean,
	) =>
		request<void>(`/workspaces/${workspaceId}/presence/editing`, {
			method: "POST",
			body: JSON.stringify({ cardId, sessionId, editing }),
		}),
};
