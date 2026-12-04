import { useCallback, useReducer, useRef, useState } from "react";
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
import { useWorkspace } from "../../shared/WorkspaceContext";
import {
	defaultBoardColumnId,
	forgetRememberedWorkspace,
	type NewTaskDestination,
	type NewTaskTarget,
	readRememberedNewTaskTarget,
	resolveNewTaskDefaults,
	writeRememberedNewTaskTarget,
} from "./myWorkNewTaskDefaults";
import { classifyNewTaskError } from "./myWorkNewTaskErrors";
import type { CreatedTaskInfo } from "./myWorkNewTaskVisibility";
import { useMyWorkNewTaskColumns } from "./useMyWorkNewTaskColumns";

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

export interface UseMyWorkNewTaskOptions {
	onCreated: (created: CreatedTask) => void;
	catalogRetry: (key: CatalogRetryKey) => void;
}

export interface NewTaskFormError {
	kind: "validation" | "session" | "network" | "columnMissing" | "notFound";
	message: string;
	retryable: boolean;
}

const COLUMN_MISSING_MESSAGE = "That column no longer exists";
const ACCESS_LOST_MESSAGE = "You no longer have access to this workspace";
const NOT_FOUND_MESSAGE = "Could not create \u2014 the target was not found";

const CATALOG_KEY_BY_FIELD: Record<string, CatalogRetryKey> = {
	assigneeIds: "assignee",
	priorityId: "priority",
	labelIds: "label",
	statusId: "status",
	projectId: "project",
	phaseId: "project",
};

export interface SubmitInput {
	title: string;
	description?: string;
}

const RESET_ALL = "resetAll";

function draftReducer(
	state: TaskMetadataDraft,
	action: TaskMetadataAction,
): TaskMetadataDraft {
	if (action.type === RESET_ALL) return createInitialTaskMetadataDraft();
	return taskMetadataReducer(state, action);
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
		assigneeIds: [...new Set([creatorId, ...draft.assigneeIds])],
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
		assigneeIds: [...new Set([creatorId, ...draft.assigneeIds])],
	};
}

/**
 * State and submit logic for the My Work New-task dialog.
 *
 * Returns: `target` / `setTarget`, `destination`, `draft` / `dispatchMetadata`
 * (workspace-scoped metadata), `columns` {status, items} / `reloadColumns`,
 * `columnId` / `setColumnId`, `boardAvailable`, `canSubmit`, `pending`,
 * `fieldErrors`, `error`, and `submit({ title, description })`, which resolves
 * to the created task (also passed to `onCreated`) or null on failure. The
 * title is owned by the caller. This hook never switches the active workspace
 * and only calls getBoard / createCard / createWorkItem.
 */
export function useMyWorkNewTask({
	onCreated,
	catalogRetry,
}: UseMyWorkNewTaskOptions) {
	const { user, workspaces, activeWorkspaceId, reloadWorkspaces } =
		useWorkspace();
	const [target, setTargetState] = useState<NewTaskTarget | null>(() =>
		resolveNewTaskDefaults(
			workspaces,
			readRememberedNewTaskTarget(user.id),
			activeWorkspaceId,
		),
	);
	const [draft, dispatchMetadata] = useReducer(
		draftReducer,
		undefined,
		createInitialTaskMetadataDraft,
	);
	const [chosenColumnId, setColumnId] = useState<number | null>(null);
	const [pending, setPending] = useState(false);
	const pendingRef = useRef(false);
	const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
	const [error, setError] = useState<NewTaskFormError | null>(null);

	const { columns, reload: reloadColumns } = useMyWorkNewTaskColumns(
		target?.workspaceId ?? null,
	);
	const defaultColumnId =
		columns.status === "ready" ? defaultBoardColumnId(columns.items) : null;
	const columnId =
		chosenColumnId !== null &&
		columns.items.some((c) => c.id === chosenColumnId)
			? chosenColumnId
			: defaultColumnId;
	const boardAvailable = columns.status === "ready" && defaultColumnId !== null;
	const destination: NewTaskDestination =
		target?.destination === "board" &&
		columns.status === "ready" &&
		!boardAvailable
			? "tracker"
			: (target?.destination ?? "board");

	const setTarget = useCallback(
		(next: NewTaskTarget) => {
			if (pendingRef.current) return;
			if (target && next.workspaceId !== target.workspaceId) {
				dispatchMetadata({ type: RESET_ALL });
				setColumnId(null);
			}
			setTargetState(next);
		},
		[target],
	);

	const canSubmit =
		target !== null &&
		!pending &&
		(destination === "tracker" || (boardAvailable && columnId !== null));

	const submit = useCallback(
		async (input: SubmitInput): Promise<CreatedTask | null> => {
			if (!target || pendingRef.current) return null;
			pendingRef.current = true;
			setPending(true);
			setFieldErrors({});
			setError(null);
			try {
				let created: CreatedTask;
				if (destination === "board" && columnId !== null) {
					const card = await api.createCard(
						target.workspaceId,
						buildBoardPayload(draft, user.id, columnId, input),
					);
					created = {
						id: card.id,
						key: card.key ?? null,
						source: "board",
						workspaceId: target.workspaceId,
						title: input.title,
						inDoneColumn:
							columns.items.find((c) => c.id === columnId)?.isDone ?? false,
					};
				} else {
					const item = await api.createWorkItem(
						target.workspaceId,
						buildTrackerPayload(draft, user.id, input),
					);
					created = {
						id: item.id,
						key: item.key ?? null,
						source: "tracker",
						workspaceId: target.workspaceId,
						title: input.title,
						inDoneColumn: false,
					};
				}
				writeRememberedNewTaskTarget(user.id, {
					workspaceId: target.workspaceId,
					destination,
				});
				onCreated(created);
				return created;
			} catch (e) {
				const outcome = classifyNewTaskError(e);
				switch (outcome.kind) {
					case "wip":
						setFieldErrors({ [outcome.field]: outcome.message });
						break;
					case "fields": {
						setFieldErrors(outcome.fieldErrors);
						const keys = new Set<CatalogRetryKey>();
						for (const field of Object.keys(outcome.fieldErrors)) {
							const key = CATALOG_KEY_BY_FIELD[field];
							if (key) keys.add(key);
						}
						for (const key of keys) catalogRetry(key);
						break;
					}
					case "columnMissing":
						setColumnId(null);
						reloadColumns();
						setError({
							kind: "columnMissing",
							message: COLUMN_MISSING_MESSAGE,
							retryable: false,
						});
						break;
					case "notFound": {
						// Decide from the FRESH list returned by the reload, not the
						// possibly stale `workspaces` captured by this closure.
						const fresh = await reloadWorkspaces().catch(() => null);
						const lost =
							fresh !== null && !fresh.some((w) => w.id === target.workspaceId);
						if (fresh !== null && lost) {
							forgetRememberedWorkspace(user.id, target.workspaceId);
							dispatchMetadata({ type: RESET_ALL });
							setColumnId(null);
							setTargetState(
								resolveNewTaskDefaults(
									fresh,
									readRememberedNewTaskTarget(user.id),
									activeWorkspaceId,
								),
							);
						}
						setError({
							kind: "notFound",
							message: lost ? ACCESS_LOST_MESSAGE : NOT_FOUND_MESSAGE,
							retryable: false,
						});
						break;
					}
					default:
						setError({
							kind: outcome.kind,
							message: outcome.message,
							retryable: outcome.kind === "network",
						});
				}
				return null;
			} finally {
				pendingRef.current = false;
				setPending(false);
			}
		},
		[
			target,
			destination,
			columnId,
			draft,
			columns.items,
			user.id,
			onCreated,
			catalogRetry,
			reloadColumns,
			reloadWorkspaces,
			activeWorkspaceId,
		],
	);

	return {
		target,
		setTarget,
		destination,
		draft,
		dispatchMetadata,
		columns,
		reloadColumns,
		columnId,
		setColumnId,
		boardAvailable,
		canSubmit,
		pending,
		fieldErrors,
		error,
		submit,
	};
}
