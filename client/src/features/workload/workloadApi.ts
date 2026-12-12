import { createApiRequest } from "../../shared/apiRequest";
import type { WorkloadItem, WorkspaceWorkload } from "./workloadTypes";

const request = createApiRequest();

export const workloadApi = {
	get: (workspaceId: number) =>
		request<WorkspaceWorkload>(`/workspaces/${workspaceId}/workload`),
	listMemberItems: (workspaceId: number, userId: number) =>
		request<{ items: WorkloadItem[] }>(
			`/workspaces/${workspaceId}/workload/members/${userId}/items`,
		),
};
