import type { ApiRequest } from "../../shared/apiRequest";
import type {
	ItemEstimate,
	OwnEstimateRequest,
	TimeSource,
} from "./trackerTypes";

/** One person's new time, and the time they saw before; null is unknown. */
export type EstimatePartChange = {
	minutes: number | null;
	from: number | null;
};

/** One Task or Subtask, or the Tasks of a sprint. */
export type AskScope = { key: string } | { sprintId: number };

/** Someone whose time is missing, for `missing` items of the scope. */
export type AskablePerson = {
	id: number;
	username: string | null;
	displayName: string;
	missing: number;
	/** For how many of these they were asked already, and the first deadline. */
	asked: number;
	dueDate: string | null;
};

/** A Task or Subtask that the signed-in person is asked to estimate. */
export type EstimateRequest = OwnEstimateRequest & {
	id: number;
	key: string;
	title: string;
	/** The Task of a Subtask. */
	task: { key: string; title: string } | null;
	askedBy: string | null;
};

export function createTrackerEstimateApi(request: ApiRequest) {
	const path = (workspaceId: number, key: string) =>
		`/workspaces/${workspaceId}/work-items/${key}/estimate`;
	const requests = (workspaceId: number, scope: AskScope) =>
		"key" in scope
			? `${path(workspaceId, scope.key)}/requests`
			: `/workspaces/${workspaceId}/tracker/sprints/${scope.sprintId}/estimate-requests`;
	return {
		/** Managers only: whom they can ask. */
		listAskablePeople: (workspaceId: number, scope: AskScope) =>
			request<{ people: AskablePerson[] }>(requests(workspaceId, scope)),

		/** Asks again when they were asked already, with this deadline. */
		askForEstimates: (
			workspaceId: number,
			scope: AskScope,
			body: { userIds: number[]; dueDate: string | null },
		) =>
			request<{ people: AskablePerson[] }>(requests(workspaceId, scope), {
				method: "POST",
				body: JSON.stringify(body),
			}),

		/** 409 `estimates_off` when its project does not use estimates. */
		getItemEstimate: (workspaceId: number, key: string) =>
			request<ItemEstimate>(path(workspaceId, key)),

		saveEstimatePart: (
			workspaceId: number,
			key: string,
			userId: number,
			change: EstimatePartChange,
		) =>
			request<ItemEstimate>(`${path(workspaceId, key)}/people/${userId}`, {
				method: "PUT",
				body: JSON.stringify(change),
			}),

		listEstimateRequests: (workspaceId: number, projectId: number) =>
			request<{ requests: EstimateRequest[] }>(
				`/workspaces/${workspaceId}/tracker/projects/${projectId}/estimate-requests`,
			),

		/** Only for who was asked; null forgets the draft. */
		saveEstimateDraft: (
			workspaceId: number,
			key: string,
			minutes: number | null,
		) =>
			request<{ request: OwnEstimateRequest }>(
				`${path(workspaceId, key)}/draft`,
				{ method: "PUT", body: JSON.stringify({ minutes }) },
			),

		/** `token` is the one of the estimate the preview was made from. */
		divideItemEstimate: (
			workspaceId: number,
			key: string,
			body: { minutes: number; token: string },
		) =>
			request<ItemEstimate>(`${path(workspaceId, key)}/divide`, {
				method: "POST",
				body: JSON.stringify(body),
			}),

		switchEstimateSource: (
			workspaceId: number,
			key: string,
			body: { source: TimeSource; token: string },
		) =>
			request<ItemEstimate>(`${path(workspaceId, key)}/source`, {
				method: "PUT",
				body: JSON.stringify(body),
			}),
	};
}
