import type { ApiRequest } from "../../shared/apiRequest";
import type { ItemEstimate } from "./trackerTypes";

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
	};
}
