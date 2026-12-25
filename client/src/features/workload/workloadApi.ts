import { createApiRequest } from "../../shared/apiRequest";
import type {
	AssignmentMark,
	AvailabilityException,
	CapacityReport,
	CapacityWeek,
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
	previewAssignment: (
		workspaceId: number,
		target: Record<string, string | number>,
	) =>
		request<{ members: AssignmentMark[] }>(
			`/workspaces/${workspaceId}/workload/assignment-preview?${new URLSearchParams(
				Object.entries(target).map(([key, value]) => [key, String(value)]),
			)}`,
		),
	getCapacity: (workspaceId: number, week: CapacityWeek) =>
		request<CapacityReport>(
			`/workspaces/${workspaceId}/workload/capacity?week=${week}`,
		),
	setWeeklyHours: (
		workspaceId: number,
		userId: number,
		weeklyMinutes: number | null,
	) =>
		request<{ userId: number; weeklyMinutes: number | null }>(
			`/workspaces/${workspaceId}/workload/members/${userId}/capacity`,
			{ method: "PUT", body: JSON.stringify({ weeklyMinutes }) },
		),
	addAvailability: (
		workspaceId: number,
		userId: number,
		exception: Omit<AvailabilityException, "id">,
	) =>
		request<AvailabilityException>(
			`/workspaces/${workspaceId}/workload/members/${userId}/availability`,
			{ method: "POST", body: JSON.stringify(exception) },
		),
	removeAvailability: (workspaceId: number, userId: number, id: number) =>
		request<void>(
			`/workspaces/${workspaceId}/workload/members/${userId}/availability/${id}`,
			{ method: "DELETE" },
		),
};
