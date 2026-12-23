import { createApiRequest } from "../../shared/apiRequest";
import type {
	WorkAttention,
	WorkloadItem,
	WorkspaceWorkload,
} from "./workloadTypes";

const request = createApiRequest();

export const workloadApi = {
	get: (workspaceId: number) =>
		request<WorkspaceWorkload>(`/workspaces/${workspaceId}/workload`),
	getAttention: (workspaceId: number) =>
		request<WorkAttention>(`/workspaces/${workspaceId}/workload/attention`),
	listMemberItems: (workspaceId: number, userId: number) =>
		request<{ items: WorkloadItem[] }>(
			`/workspaces/${workspaceId}/workload/members/${userId}/items`,
		),
};
