import type { ApiRequest } from "../../shared/apiRequest";
import type { TrackerSprint, WorkItem } from "./trackerTypes";

/** Fields to save; a null date is cleared. */
export type SprintChanges = {
	name?: string;
	goal?: string;
	startDate?: string | null;
	endDate?: string | null;
};

/** Where a Task goes: a sprint or none, after or before which Task. */
export type TaskSprintMove = {
	version: number;
	sprintId: number | null;
	/** The sprint it was shown in, so that an old view is refused. */
	fromSprintId: number | null;
	beforeKey?: string;
	afterKey?: string;
};

export function createTrackerSprintApi(request: ApiRequest) {
	return {
		listTrackerSprints: (workspaceId: number, projectId: number) =>
			request<{ sprints: TrackerSprint[] }>(
				`/workspaces/${workspaceId}/tracker/projects/${projectId}/sprints`,
			),

		createTrackerSprint: (
			workspaceId: number,
			projectId: number,
			body: SprintChanges,
		) =>
			request<TrackerSprint>(
				`/workspaces/${workspaceId}/tracker/projects/${projectId}/sprints`,
				{ method: "POST", body: JSON.stringify(body) },
			),

		updateTrackerSprint: (
			workspaceId: number,
			id: number,
			patch: SprintChanges & { version: number },
		) =>
			request<TrackerSprint>(
				`/workspaces/${workspaceId}/tracker/sprints/${id}`,
				{ method: "PATCH", body: JSON.stringify(patch) },
			),

		deleteTrackerSprint: (workspaceId: number, id: number, version: number) =>
			request<void>(`/workspaces/${workspaceId}/tracker/sprints/${id}`, {
				method: "DELETE",
				body: JSON.stringify({ version }),
			}),

		startTrackerSprint: (workspaceId: number, id: number, version: number) =>
			request<TrackerSprint>(
				`/workspaces/${workspaceId}/tracker/sprints/${id}/start`,
				{ method: "POST", body: JSON.stringify({ version }) },
			),

		moveTaskInSprint: (
			workspaceId: number,
			key: string,
			move: TaskSprintMove,
		) =>
			request<WorkItem>(`/workspaces/${workspaceId}/work-items/${key}/sprint`, {
				method: "PATCH",
				body: JSON.stringify(move),
			}),
	};
}
