import type { ApiRequest } from "../../shared/apiRequest";
import type {
	ProjectDeletion,
	ProjectDeletionChoices,
} from "./projectDeletion";
import type { TrackerProject } from "./trackerTypes";

/** Archiving a project, bringing it back and deleting it (#472, #564). */
export function createProjectLifecycleApi(request: ApiRequest) {
	return {
		listArchivedProjects: (workspaceId: number) =>
			request<TrackerProject[]>(
				`/workspaces/${workspaceId}/tracker/projects?archived=true`,
			),

		archiveTrackerProject: (workspaceId: number, id: number) =>
			request<TrackerProject>(
				`/workspaces/${workspaceId}/tracker/projects/${id}/archive`,
				{ method: "POST" },
			),

		unarchiveTrackerProject: (workspaceId: number, id: number) =>
			request<TrackerProject>(
				`/workspaces/${workspaceId}/tracker/projects/${id}/unarchive`,
				{ method: "POST" },
			),

		getTrackerProjectDeletion: (workspaceId: number, id: number) =>
			request<ProjectDeletion>(
				`/workspaces/${workspaceId}/tracker/projects/${id}/deletion`,
			),

		deleteTrackerProject: (
			workspaceId: number,
			id: number,
			choices?: ProjectDeletionChoices,
		) =>
			request<void>(`/workspaces/${workspaceId}/tracker/projects/${id}`, {
				method: "DELETE",
				...(choices && { body: JSON.stringify(choices) }),
			}),
	};
}
