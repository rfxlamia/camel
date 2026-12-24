import type { ApiRequest } from "../../shared/apiRequest";
import type { ItemEstimate, TimeSource } from "./trackerTypes";

/** One person's new time, and the time they saw before; null is unknown. */
export type EstimatePartChange = {
	minutes: number | null;
	from: number | null;
};

export function createTrackerEstimateApi(request: ApiRequest) {
	const path = (workspaceId: number, key: string) =>
		`/workspaces/${workspaceId}/work-items/${key}/estimate`;
	return {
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
