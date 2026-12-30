import { createApiRequest } from "../../shared/apiRequest";
export interface SearchResult {
	kind: "task" | "project";
	/** Task rows only: where the task lives (board card or tracker item). */
	columnId?: number | null;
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
