import { api } from "../../api";
import type {
	BoardCreatePayload,
	TrackerCreatePayload,
} from "../../shared/taskCreateContracts";
import {
	createInitialTaskMetadataDraft,
	selectTaskMetadataPayload,
	type TaskMetadataAction,
	type TaskMetadataDraft,
	taskMetadataReducer,
} from "../../shared/taskMetadataDraft";
import type { Workspace } from "../workspaces";
import {
	forgetRememberedWorkspace,
	type NewTaskDestination,
	type NewTaskTarget,
	readRememberedNewTaskTarget,
	resolveNewTaskDefaults,
} from "./myWorkNewTaskDefaults";
import { classifyNewTaskError } from "./myWorkNewTaskErrors";
import type { CreatedTaskInfo } from "./myWorkNewTaskVisibility";

export type CatalogRetryKey =
	| "assignee"
	| "priority"
	| "label"
	| "status"
	| "project";

export interface CreatedTask extends CreatedTaskInfo {
	id: number;
	key: string | null;
}

export interface NewTaskFormError {
	kind:
		| "validation"
		| "session"
		| "network"
		| "server"
		| "columnMissing"
		| "notFound";
	message: string;
	retryable: boolean;
}

export interface SubmitInput {
	title: string;
	description?: string;
	/** Tracker only: the chosen status is in a completed/canceled group. */
	statusIsDone?: boolean;
}

const COLUMN_MISSING_MESSAGE = "That column no longer exists";
const ACCESS_LOST_MESSAGE = "You no longer have access to this workspace";
const NOT_FOUND_MESSAGE = "Could not create — the target was not found";

const CATALOG_KEY_BY_FIELD: Record<string, CatalogRetryKey> = {
	assigneeIds: "assignee",
	priorityId: "priority",
	labelIds: "label",
	statusId: "status",
	projectId: "project",
	phaseId: "project",
};

export const RESET_ALL = "resetAll";

export function draftReducer(
	state: TaskMetadataDraft,
	action: TaskMetadataAction,
): TaskMetadataDraft {
	if (action.type === RESET_ALL) return createInitialTaskMetadataDraft();
	return taskMetadataReducer(state, action);
}

function assigneesWithCreator(draft: TaskMetadataDraft, creatorId: number) {
	return [...new Set([creatorId, ...draft.assigneeIds])];
}

function buildBoardPayload(
	draft: TaskMetadataDraft,
	creatorId: number,
	columnId: number,
	input: SubmitInput,
): BoardCreatePayload {
	const {
		statusId: _s,
		startDate: _a,
		endDate: _b,
		...meta
	} = selectTaskMetadataPayload(draft);
	return {
		...meta,
		columnId,
		title: input.title,
		...(input.description ? { description: input.description } : {}),
		assigneeIds: assigneesWithCreator(draft, creatorId),
	};
}

function buildTrackerPayload(
	draft: TaskMetadataDraft,
	creatorId: number,
	input: SubmitInput,
): TrackerCreatePayload {
	const { dueDate: _d, ...meta } = selectTaskMetadataPayload(draft);
	return {
		...meta,
		title: input.title,
		...(input.description ? { description: input.description } : {}),
		assigneeIds: assigneesWithCreator(draft, creatorId),
	};
}

export interface CreateTaskRequest {
	target: NewTaskTarget;
	destination: NewTaskDestination;
	columnId: number | null;
	columnIsDone: boolean;
	draft: TaskMetadataDraft;
	creatorId: number;
	input: SubmitInput;
}

/** Calls exactly one create API (createCard or createWorkItem). */
export async function createTask(req: CreateTaskRequest): Promise<CreatedTask> {
	const { target, destination, columnId, draft, creatorId, input } = req;
	const base = {
		workspaceId: target.workspaceId,
		title: input.title,
		description: input.description ?? null,
	};
	if (destination === "board") {
		if (columnId === null) {
			throw new Error("Board destination requires a resolved column");
		}
		const card = await api.createCard(
			target.workspaceId,
			buildBoardPayload(draft, creatorId, columnId, input),
		);
		return {
			...base,
			id: card.id,
			key: card.key ?? null,
			source: "board",
			inDoneColumn: req.columnIsDone,
		};
	}
	const item = await api.createWorkItem(
		target.workspaceId,
		buildTrackerPayload(draft, creatorId, input),
	);
	return {
		...base,
		id: item.id,
		key: item.key ?? null,
		source: "tracker",
		inDoneColumn: input.statusIsDone ?? false,
	};
}

export interface FailureOutcome {
	fieldErrors: Record<string, string>;
	error: NewTaskFormError | null;
	/** True when the selected column must be dropped and columns reloaded. */
	reloadColumns: boolean;
	/** Set when access was lost: the workspace-scoped form must be reset. */
	retarget?: { target: NewTaskTarget | null };
}

export interface FailureContext {
	workspaceId: number;
	userId: number;
	activeWorkspaceId: number | null;
	reloadWorkspaces: () => Promise<Workspace[]>;
	catalogRetry: (key: CatalogRetryKey) => void;
}

/** Maps a create failure to form state. Runs catalogRetry for stale catalogs. */
export async function resolveCreateFailure(
	failure: unknown,
	ctx: FailureContext,
): Promise<FailureOutcome> {
	const outcome = classifyNewTaskError(failure);
	const none = { fieldErrors: {}, error: null, reloadColumns: false };
	switch (outcome.kind) {
		case "wip":
			return { ...none, fieldErrors: { [outcome.field]: outcome.message } };
		case "fields": {
			const keys = new Set<CatalogRetryKey>();
			for (const field of Object.keys(outcome.fieldErrors)) {
				const key = CATALOG_KEY_BY_FIELD[field];
				if (key) keys.add(key);
			}
			for (const key of keys) ctx.catalogRetry(key);
			return { ...none, fieldErrors: outcome.fieldErrors };
		}
		case "columnMissing":
			return {
				...none,
				reloadColumns: true,
				error: {
					kind: "columnMissing",
					message: COLUMN_MISSING_MESSAGE,
					retryable: false,
				},
			};
		case "notFound":
			return resolveNotFound(ctx);
		default:
			return {
				...none,
				error: {
					kind: outcome.kind,
					message: outcome.message,
					retryable: outcome.kind === "network",
				},
			};
	}
}

async function resolveNotFound(ctx: FailureContext): Promise<FailureOutcome> {
	// Decide from the FRESH list returned by the reload, not the possibly
	// stale `workspaces` captured by the caller's closure.
	const fresh = await ctx.reloadWorkspaces().catch(() => null);
	const lost = fresh !== null && !fresh.some((w) => w.id === ctx.workspaceId);
	const base = { fieldErrors: {}, reloadColumns: false };
	const error = (message: string): NewTaskFormError => ({
		kind: "notFound",
		message,
		retryable: false,
	});
	if (fresh === null || !lost) {
		return { ...base, error: error(NOT_FOUND_MESSAGE) };
	}
	forgetRememberedWorkspace(ctx.userId, ctx.workspaceId);
	return {
		...base,
		error: error(ACCESS_LOST_MESSAGE),
		retarget: {
			target: resolveNewTaskDefaults(
				fresh,
				readRememberedNewTaskTarget(ctx.userId),
				ctx.activeWorkspaceId,
			),
		},
	};
}
