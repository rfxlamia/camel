import type { ApiRequest } from "../../shared/apiRequest";
import type { EpicState, TrackerEpic } from "./trackerTypes";

export function createTrackerEpicApi(request: ApiRequest) {
	return {
		listTrackerEpics: (workspaceId: number, projectId: number) =>
			request<{ epics: TrackerEpic[] }>(
				`/workspaces/${workspaceId}/tracker/projects/${projectId}/epics`,
			),

		createTrackerEpic: (
			workspaceId: number,
			projectId: number,
			body: { title: string; description?: string },
		) =>
			request<TrackerEpic>(
				`/workspaces/${workspaceId}/tracker/projects/${projectId}/epics`,
				{ method: "POST", body: JSON.stringify(body) },
			),

		updateTrackerEpic: (
			workspaceId: number,
			id: number,
			patch: {
				version: number;
				title?: string;
				description?: string;
				state?: EpicState;
				/** `YYYY-MM-DD`, or null to clear. */
				startDate?: string | null;
				targetDate?: string | null;
				/** The Epic to follow; null puts this one first. */
				afterEpicId?: number | null;
				/** With state done and open Tasks: why it is done. */
				reason?: string;
				/** Takes the Epic's Tasks along, after the member's yes. */
				projectId?: number;
			},
		) =>
			request<TrackerEpic>(`/workspaces/${workspaceId}/tracker/epics/${id}`, {
				method: "PATCH",
				body: JSON.stringify(patch),
			}),
	};
}
