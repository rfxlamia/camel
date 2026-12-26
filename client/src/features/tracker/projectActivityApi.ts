import type { ApiRequest } from "../../shared/apiRequest";

/** One stored card event for a project, as the activity route returns it. */
export type ProjectActivityEvent = {
	id: number;
	type: string;
	cardId: number | null;
	cardTitle: string | null;
	actor: { username: string; displayName: string } | null;
	createdAt: string;
};

export function createProjectActivityApi(request: ApiRequest) {
	return {
		getProjectActivity: (workspaceId: number, projectId: number) =>
			request<{ events: ProjectActivityEvent[] }>(
				`/workspaces/${workspaceId}/tracker/projects/${projectId}/activity`,
			),
	};
}
