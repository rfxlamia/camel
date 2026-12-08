import { createApiRequest } from "../../shared/apiRequest";
export interface SearchResult {
	kind: "task" | "project";
	targetId: number;
	workspaceId: number;
	title: string;
	href: string;
}
const request = createApiRequest();
export const searchApi = {
	search: (workspaceId: number, q: string, signal: AbortSignal) =>
		request<SearchResult[]>(
			`/workspaces/${workspaceId}/search?q=${encodeURIComponent(q)}`,
			{ signal },
		),
};
