export type BoardCreatePayload = {
	columnId: number;
	title: string;
	description?: string;
	assigneeIds?: number[];
	priorityId?: number | null;
	labelIds?: number[];
	projectId?: number | null;
	phaseId?: number | null;
	epicId?: number | null;
	dueDate?: string | null;
	/** Checklist item titles created with the card, in order. */
	checklist?: string[];
	attachments?: Array<{ thumbnail: File; original: File }>;
};

export type TrackerCreatePayload = {
	title: string;
	description?: string;
	statusId?: number;
	priorityId?: number | null;
	labelIds?: number[];
	assigneeIds?: number[];
	projectId?: number | null;
	phaseId?: number | null;
	epicId?: number | null;
	sprintId?: number;
	startDate?: string | null;
	endDate?: string | null;
};

export type TaskCreateFieldErrors = Partial<
	Record<
		| "columnId"
		| "title"
		| "description"
		| "checklist"
		| "statusId"
		| "assigneeIds"
		| "priorityId"
		| "labelIds"
		| "projectId"
		| "phaseId"
		| "epicId"
		| "sprintId"
		| "dueDate"
		| "startDate"
		| "endDate",
		string
	>
>;

export function backlogAssignmentError(errors?: TaskCreateFieldErrors) {
	return errors?.columnId ===
		"column signable assignee must be a member of this workspace"
		? "Choose a new automatic assignee for Backlog, then try again."
		: null;
}
