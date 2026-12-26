// #472 (R2, R6): a project's own workflow. A leaf of the transport entry.
import type { ApiRequest } from "../../shared/apiRequest";
import type {
	ProjectDeletion,
	ProjectDeletionChoices,
} from "./projectDeletion";

export function createTrackerWorkflowApi(request: ApiRequest) {
	const path = (workspaceId: number, id: number) =>
		`/workspaces/${workspaceId}/tracker/projects/${id}/workflow`;
	return {
		/** Gives the project its own copy of the workspace's columns. */
		customizeProjectColumns: (workspaceId: number, id: number) =>
			request<{ columns: { id: number; title: string }[] }>(
				path(workspaceId, id),
				{ method: "POST" },
			),

		/** Where the cards of the project's own columns would go. */
		getProjectColumnReturn: (workspaceId: number, id: number) =>
			request<ProjectDeletion>(`${path(workspaceId, id)}/return`),

		returnProjectColumns: (
			workspaceId: number,
			id: number,
			choices: ProjectDeletionChoices,
		) =>
			request<void>(path(workspaceId, id), {
				method: "DELETE",
				body: JSON.stringify(choices),
			}),
	};
}
