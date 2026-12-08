import { createApiRequest } from "../../shared/apiRequest";
export type StarKind = "board" | "project" | "task";
export interface StarredItem {
	kind: StarKind;
	targetId: number;
	workspaceId: number;
	title: string;
	href: string;
}
const request = createApiRequest();
export const starredApi = {
	list: (workspaceId: number) =>
		request<StarredItem[]>(`/workspaces/${workspaceId}/stars`),
	set: (
		workspaceId: number,
		kind: StarKind,
		targetId: number,
		enabled: boolean,
	) =>
		request<void>(`/workspaces/${workspaceId}/stars/${kind}/${targetId}`, {
			method: enabled ? "PUT" : "DELETE",
		}),
};
