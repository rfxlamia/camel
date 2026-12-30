import type { ApiRequest } from "../../shared/apiRequest";
import type { TrackerCreatePayload } from "../../shared/taskCreateContracts";
import type { ConvertRequest } from "../../shared/workItemConvert";
import type { TrackerEvent, WorkItem } from "../../types";
import type {
	Restored,
	RestoredProject,
	TrashEntry,
	TrashedProject,
} from "./trashTypes";

export function createWorkItemApi(request: ApiRequest) {
	return {
		createWorkItem: (workspaceId: number, body: TrackerCreatePayload) =>
			request<WorkItem>(`/workspaces/${workspaceId}/work-items`, {
				method: "POST",
				body: JSON.stringify(body),
			}),

		listWorkItems: (
			workspaceId: number,
			opts?: { q?: string; projectId?: number },
		) => {
			const params = new URLSearchParams();
			if (opts?.q !== undefined) params.set("q", opts.q);
			if (opts?.projectId !== undefined)
				params.set("projectId", String(opts.projectId));
			const query = params.toString();
			return request<WorkItem[]>(
				query
					? `/workspaces/${workspaceId}/work-items?${query}`
					: `/workspaces/${workspaceId}/work-items`,
			);
		},

		getWorkItem: (workspaceId: number, key: string) =>
			request<WorkItem>(`/workspaces/${workspaceId}/work-items/${key}`),

		updateWorkItem: (
			workspaceId: number,
			key: string,
			patch: {
				title?: string;
				description?: string;
				statusId?: number;
				priorityId?: number | null;
				assigneeIds?: number[];
				labelIds?: number[];
				projectId?: number | null;
				phaseId?: number | null;
				epicId?: number | null;
				startDate?: string | null;
				endDate?: string | null;
				version?: number;
			},
		) =>
			request<WorkItem>(
				`/workspaces/${workspaceId}/work-items/${encodeURIComponent(key)}`,
				{
					method: "PATCH",
					body: JSON.stringify(patch),
				},
			),

		/** Asks with a preview first; `sendAsking` confirms it (#556). */
		convertWorkItem: (workspaceId: number, key: string, body: ConvertRequest) =>
			request<{ converted: { id: number; key: string } }>(
				`/workspaces/${workspaceId}/work-items/${key}/convert`,
				{ method: "POST", body: JSON.stringify(body) },
			),

		/** Moves an item to Trash; `sendAsking` asks what it needs to (#557). */
		trashWorkItem: (
			workspaceId: number,
			key: string,
			body: { version: number },
		) =>
			request<{ deleted: { id: number; key: string }; count: number }>(
				`/workspaces/${workspaceId}/work-items/${key}/delete`,
				{ method: "POST", body: JSON.stringify(body) },
			),

		listTrash: (workspaceId: number, offset = 0, q = "") => {
			const params = new URLSearchParams();
			if (offset) params.set("offset", String(offset));
			if (q) params.set("q", q);
			return request<{
				hasMore?: boolean;
				entries: TrashEntry[];
				projects: TrashedProject[];
			}>(`/workspaces/${workspaceId}/trash${params.size ? `?${params}` : ""}`);
		},

		/** With `group`, everything deleted together; asks with a preview first. */
		restoreFromTrash: (
			workspaceId: number,
			key: string,
			body: { group?: boolean },
		) =>
			request<Restored>(`/workspaces/${workspaceId}/trash/${key}/restore`, {
				method: "POST",
				body: JSON.stringify(body),
			}),

		/** Brings back a project and what was deleted with it (#564). */
		restoreProjectFromTrash: (
			workspaceId: number,
			projectId: number,
			body: { name?: string },
		) =>
			request<RestoredProject>(
				`/workspaces/${workspaceId}/trash/projects/${projectId}/restore`,
				{ method: "POST", body: JSON.stringify(body) },
			),

		listSubtasks: async (workspaceId: number, parentKey: string) =>
			(
				await request<{ subtasks: WorkItem[] }>(
					`/workspaces/${workspaceId}/work-items/${parentKey}/subtasks`,
				)
			).subtasks,

		createSubtask: (
			workspaceId: number,
			parentKey: string,
			body: { title: string },
		) =>
			request<WorkItem>(
				`/workspaces/${workspaceId}/work-items/${parentKey}/subtasks`,
				{ method: "POST", body: JSON.stringify(body) },
			),

		reorderWorkItem: (
			workspaceId: number,
			key: string,
			body: { beforeKey?: string; afterKey?: string },
		) =>
			request<WorkItem>(
				`/workspaces/${workspaceId}/work-items/${key}/position`,
				{
					method: "PATCH",
					body: JSON.stringify(body),
				},
			),

		deleteWorkItem: (
			workspaceId: number,
			key: string,
			body?: { version?: number },
		) =>
			request<void>(`/workspaces/${workspaceId}/work-items/${key}`, {
				method: "DELETE",
				body: JSON.stringify(body ?? {}),
			}),

		getWorkItemChangelog: (workspaceId: number, key: string) =>
			request<{ events: TrackerEvent[] }>(
				`/workspaces/${workspaceId}/work-items/${key}/events`,
			),
	};
}
