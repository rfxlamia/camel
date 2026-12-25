import type { ApiRequest } from "../../shared/apiRequest";

/** A saved Timeline snapshot, without its contents (#412). */
export type BaselineSummary = {
	id: number;
	name: string;
	createdAt: string;
	savedBy: string;
};

export type BaselinePhase = {
	id: number;
	name: string;
	startDate: string | null;
	endDate: string | null;
};

/** A Task as it was saved, with the dates the Timeline showed. */
export type BaselineTask = {
	id: number;
	key: string;
	title: string;
	phaseId: number | null;
	startDate: string | null;
	endDate: string | null;
	canceled: boolean;
};

export type BaselineDetail = BaselineSummary & {
	phases: BaselinePhase[];
	tasks: BaselineTask[];
};

export function createTrackerBaselineApi(request: ApiRequest) {
	const path = (workspaceId: number, projectId: number) =>
		`/workspaces/${workspaceId}/tracker/projects/${projectId}/baselines`;

	return {
		listTrackerBaselines: (workspaceId: number, projectId: number) =>
			request<{ baselines: BaselineSummary[] }>(path(workspaceId, projectId)),

		getTrackerBaseline: (workspaceId: number, projectId: number, id: number) =>
			request<BaselineDetail>(`${path(workspaceId, projectId)}/${id}`),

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
