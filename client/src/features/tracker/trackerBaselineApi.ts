import type { ApiRequest } from "../../shared/apiRequest";

/** A saved Timeline snapshot, without its contents (#412). */
export type BaselineSummary = {
	id: number;
	name: string;
	createdAt: string;
	savedBy: string;
};

export function createTrackerBaselineApi(request: ApiRequest) {
	const path = (workspaceId: number, projectId: number) =>
		`/workspaces/${workspaceId}/tracker/projects/${projectId}/baselines`;

	return {
		listTrackerBaselines: (workspaceId: number, projectId: number) =>
			request<{ baselines: BaselineSummary[] }>(path(workspaceId, projectId)),

		saveTrackerBaseline: (
			workspaceId: number,
			projectId: number,
			name: string,
		) =>
			request<BaselineSummary>(path(workspaceId, projectId), {
				method: "POST",
				body: JSON.stringify({ name }),
			}),
	};
}
