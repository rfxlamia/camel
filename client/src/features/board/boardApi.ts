import type { ApiRequest } from "../../shared/apiRequest";
import type { BoardCreatePayload } from "../../shared/taskCreateContracts";
import type {
	ActivityEvent,
	Board,
	Card,
	CardAttachment,
	Column,
	FlowMetrics,
	MetricsHistoryBucket,
} from "../../types";
import type { ColumnPatch } from "./boardTypes";
import type {
	ColumnDeletionPreview,
	DeletionConfirmation,
} from "./columnDeletion";
import type { TemplateColumn } from "./templates";

export type CardAttachmentUploadResponse = {
	attachments: CardAttachment[];
	acceptedCount: number;
	addedCount: number;
	rejectedCount: number;
	requestedCount: number;
	total: number;
	totalCount: number;
	limit: number;
	message?: string;
};
function cardAttachmentBasePath(
	workspaceId: number,
	cardId: number,
	attachmentId: number,
): string {
	return `/api/workspaces/${workspaceId}/cards/${cardId}/attachments/${attachmentId}`;
}
export function cardAttachmentThumbnailUrl(
	workspaceId: number,
	cardId: number,
	attachmentId: number,
): string {
	return `${cardAttachmentBasePath(workspaceId, cardId, attachmentId)}/thumbnail`;
}
export function cardAttachmentOriginalUrl(
	workspaceId: number,
	cardId: number,
	attachmentId: number,
): string {
	return `${cardAttachmentBasePath(workspaceId, cardId, attachmentId)}/original`;
}
export function cardAttachmentDownloadUrl(
	workspaceId: number,
	cardId: number,
	attachmentId: number,
): string {
	return `${cardAttachmentBasePath(workspaceId, cardId, attachmentId)}/original/download`;
}
function serializeBoardCreateMetadata(body: BoardCreatePayload): string {
	return JSON.stringify({
		columnId: body.columnId,
		title: body.title,
		description: body.description ?? "",
		assigneeIds: body.assigneeIds,
		priorityId: body.priorityId,
		labelIds: body.labelIds,
		projectId: body.projectId,
		phaseId: body.phaseId,
		epicId: body.epicId,
		dueDate: body.dueDate,
		checklist: body.checklist,
	});
}
function buildAttachmentFormData(
	pairs: Array<{ thumbnail: File; original: File }>,
): FormData {
	const formData = new FormData();
	for (const pair of pairs) {
		formData.append("thumbnail", pair.thumbnail);
		formData.append("original", pair.original);
	}
	return formData;
}
export function createBoardApi(request: ApiRequest) {
	return {
		/** Subtask cards come only on request; `subtaskCount` always does. */
		getBoard: (
			workspaceId: number,
			options?: { subtasks?: boolean; projectId?: number },
		) => {
			const query = new URLSearchParams({
				...(options?.subtasks && { subtasks: "1" }),
				...(options?.projectId && { projectId: String(options.projectId) }),
			}).toString();
			return request<Board>(
				`/workspaces/${workspaceId}/board${query && `?${query}`}`,
			);
		},

		getMetrics: (workspaceId: number, projectId?: number) =>
			request<FlowMetrics>(
				`/workspaces/${workspaceId}/metrics${projectId === undefined ? "" : `?projectId=${projectId}`}`,
			),
		getMetricsHistory: (
			workspaceId: number,
			weeks?: number,
			projectId?: number,
		) => {
			const params = new URLSearchParams();
			if (weeks !== undefined) params.set("weeks", String(weeks));
			if (projectId !== undefined) params.set("projectId", String(projectId));
			return request<{ weeks: MetricsHistoryBucket[] }>(
				`/workspaces/${workspaceId}/metrics/history${params.size ? `?${params}` : ""}`,
			);
		},
		getCard: (workspaceId: number, id: number) =>
			request<Card>(`/workspaces/${workspaceId}/cards/${id}`),

		createCard: (workspaceId: number, body: BoardCreatePayload) => {
			if (body.attachments && body.attachments.length > 0) {
				const formData = buildAttachmentFormData(body.attachments);
				formData.set("metadata", serializeBoardCreateMetadata(body));
				return request<Card>(
					`/workspaces/${workspaceId}/cards`,
					{
						method: "POST",
						body: formData,
					},
					{ userInitiated: true, userAction: "submit" },
				);
			}
			return request<Card>(
				`/workspaces/${workspaceId}/cards`,
				{
					method: "POST",
					body: serializeBoardCreateMetadata(body),
				},
				{ userInitiated: true, userAction: "submit" },
			);
		},

		uploadCardAttachments: (
			workspaceId: number,
			cardId: number,
			pairs: Array<{ thumbnail: File; original: File }>,
		) => {
			const formData = buildAttachmentFormData(pairs);
			return request<CardAttachmentUploadResponse>(
				`/workspaces/${workspaceId}/cards/${cardId}/attachments`,
				{
					method: "POST",
					body: formData,
				},
				{ userInitiated: true, userAction: "upload-attachment" },
			);
		},

		deleteCardAttachment: (
			workspaceId: number,
			cardId: number,
			attachmentId: number,
		) =>
			request<void>(
				`/workspaces/${workspaceId}/cards/${cardId}/attachments/${attachmentId}`,
				{ method: "DELETE" },
				{ userInitiated: true, userAction: "delete-attachment" },
			),

		updateCard: (
			workspaceId: number,
			id: number,
			patch: {
				title?: string;
				description?: string;
				assigneeIds?: number[];
				dueDate?: string | null;
				startDate?: string | null;
				priorityId?: number | null;
				labelIds?: number[];
				projectId?: number | null;
				phaseId?: number | null;
				epicId?: number | null;
				version?: number;
			},
		) =>
			request<Card>(
				`/workspaces/${workspaceId}/cards/${id}`,
				{
					method: "PATCH",
					body: JSON.stringify(patch),
				},
				{ userInitiated: true, userAction: "Save" },
			),

		deleteCard: (workspaceId: number, id: number, version?: number) =>
			request<void>(`/workspaces/${workspaceId}/cards/${id}`, {
				method: "DELETE",
				body: JSON.stringify({ version }),
			}),

		getCardActivity: (workspaceId: number, id: number) =>
			request<{ events: ActivityEvent[] }>(
				`/workspaces/${workspaceId}/cards/${id}/activity`,
			),

		moveCard: (
			workspaceId: number,
			id: number,
			body: {
				toColumnId: number;
				/** Among the target's Tasks, or all its cards `withSubtasks`. */
				index: number;
				version?: number;
				withSubtasks?: boolean;
			},
		) =>
			request<Card>(
				`/workspaces/${workspaceId}/cards/${id}/move`,
				{
					method: "POST",
					body: JSON.stringify(body),
				},
				{ userInitiated: true, userAction: "drag-drop" },
			),

		createColumn: (workspaceId: number, title: string, projectId?: number) =>
			request<Column>(`/workspaces/${workspaceId}/columns`, {
				method: "POST",
				body: JSON.stringify({ title, projectId }),
			}),

		applyTemplate: (
			workspaceId: number,
			body: { templateName: string; columns: TemplateColumn[] },
		) =>
			request<Column[]>(`/workspaces/${workspaceId}/columns/batch`, {
				method: "POST",
				body: JSON.stringify(body),
			}),

		updateColumn: (workspaceId: number, id: number, patch: ColumnPatch) =>
			request<Column>(`/workspaces/${workspaceId}/columns/${id}`, {
				method: "PATCH",
				body: JSON.stringify(patch),
			}),

		getColumnDeletion: (workspaceId: number, id: number) =>
			request<ColumnDeletionPreview>(
				`/workspaces/${workspaceId}/columns/${id}/deletion`,
			),

		deleteColumn: (
			workspaceId: number,
			id: number,
			confirmation?: DeletionConfirmation,
		) =>
			request<void>(`/workspaces/${workspaceId}/columns/${id}`, {
				method: "DELETE",
				...(confirmation && { body: JSON.stringify(confirmation) }),
			}),
	};
}
