import { createApiRequest } from "../../shared/apiRequest";
import type { WorkspaceWorkload } from "./workloadTypes";

const request = createApiRequest();

export const workloadApi = {
	get: (workspaceId: number) =>
		request<WorkspaceWorkload>(`/workspaces/${workspaceId}/workload`),
};
