import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { createInitialTaskMetadataDraft } from "../../shared/taskMetadataDraft";
import { useWorkspace } from "../../shared/WorkspaceContext";
import { backlogError, taskBacklog } from "../board";
import {
	type NewTaskTarget,
	readRememberedNewTaskTarget,
	resolveNewTaskDefaults,
	writeRememberedNewTaskTarget,
} from "./myWorkNewTaskDefaults";
import { useMyWorkNewTaskColumns } from "./useMyWorkNewTaskColumns";
import {
	type CatalogRetryKey,
	type CreatedTask,
	createTask,
	draftReducer,
	type NewTaskFormError,
	RESET_ALL,
	resolveCreateFailure,
	type SubmitInput,
} from "./useMyWorkNewTaskSubmit";

export type { CatalogRetryKey, CreatedTask, NewTaskFormError, SubmitInput };

export interface UseMyWorkNewTaskOptions {
	onCreated: (created: CreatedTask) => void;
	catalogRetry: (key: CatalogRetryKey) => void;
}

/**
 * State and submit logic for the My Work New-task dialog.
 *
 * Returns: `target` / `setTarget`, `draft` / `dispatchMetadata`
 * (workspace-scoped metadata), `columns` {status, items} / `reloadColumns`,
 * `columnId`, `boardAvailable`, `canSubmit`, `pending`,
 * `fieldErrors`, `error`, and `submit({ title, description })`, which resolves
 * to the created task (also passed to `onCreated`) or null on failure. The
 * title is owned by the caller. This hook never switches the active workspace
 * and only calls getBoard / createCard.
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
	const [pending, setPending] = useState(false);
	const pendingRef = useRef(false);
	const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
	const [error, setError] = useState<NewTaskFormError | null>(null);

	const { columns, reload: reloadColumns } = useMyWorkNewTaskColumns(
		target?.workspaceId ?? null,
		draft.projectId,
	);
	// A create still running when this changes needs the latest of both.
	const latest = useRef({ projectId: draft.projectId, reloadColumns });
	latest.current = { projectId: draft.projectId, reloadColumns };
	// A refusal about the Backlog belongs to the project it was sent for.
	const [refusedFor, setRefusedFor] = useState(draft.projectId);
	if (refusedFor !== draft.projectId) {
		setRefusedFor(draft.projectId);
		setFieldErrors(({ columnId: _error, ...rest }) => rest);
	}
	const backlog =
		columns.status === "ready" ? taskBacklog(columns.items) : null;
	const columnId = backlog?.id ?? null;
	const unavailable = columns.status === "ready" ? backlogError(backlog) : null;
	const boardAvailable = backlog !== null && !unavailable;
	const setTarget = useCallback(
		(next: NewTaskTarget) => {
			if (pendingRef.current) return;
			if (target && next.workspaceId !== target.workspaceId) {
				dispatchMetadata({ type: RESET_ALL });

				setFieldErrors({});
				setError(null);
			}
			setTargetState(next);
		},
		[target],
	);

	// The target workspace can vanish from the list while the dialog is open
	// (e.g. another flow reloads workspaces after access is lost). Re-resolve
	// so the select never shows an option that submit does not target. Errors
	// are kept so an access-lost message from a failed submit stays visible.
	useEffect(() => {
		if (pendingRef.current || !target) return;
		if (workspaces.some((w) => w.id === target.workspaceId)) return;
		dispatchMetadata({ type: RESET_ALL });

		setTargetState(
			resolveNewTaskDefaults(
				workspaces,
				readRememberedNewTaskTarget(user.id),
				activeWorkspaceId,
			),
		);
	}, [target, workspaces, user.id, activeWorkspaceId]);

	const canSubmit = target !== null && !pending && boardAvailable;

	const submit = useCallback(
		async (input: SubmitInput): Promise<CreatedTask | null> => {
			if (!target || pendingRef.current) return null;
			if (!boardAvailable || columnId === null) {
				return null;
			}
			pendingRef.current = true;
			setPending(true);
			setFieldErrors({});
			setError(null);
			let created: CreatedTask;
			try {
				created = await createTask({
					target,
					columnId,
					draft,
					creatorId: user.id,
					input,
				});
			} catch (e) {
				const outcome = await resolveCreateFailure(e, {
					workspaceId: target.workspaceId,
					userId: user.id,
					activeWorkspaceId,
					reloadWorkspaces,
					catalogRetry,
				});
				const { columnId: refused, ...others } = outcome.fieldErrors;
				// The project may have been customized or returned (#472).
				if (refused !== undefined) latest.current.reloadColumns();
				setFieldErrors(
					latest.current.projectId === draft.projectId
						? outcome.fieldErrors
						: others,
				);
				setError(outcome.error);
				if (outcome.retarget) {
					dispatchMetadata({ type: RESET_ALL });

					setTargetState(outcome.retarget.target);
				}
				return null;
			} finally {
				pendingRef.current = false;
				setPending(false);
			}
			// The task exists now: a failure below must never be reported as a
			// create failure, or a retry would create a duplicate.
			try {
				writeRememberedNewTaskTarget(user.id, {
					workspaceId: target.workspaceId,
					destination: "board",
				});
				onCreated(created);
			} catch (e) {
				console.error("My Work new task: post-create handling failed", e);
			}
			return created;
		},
		[
			target,
			boardAvailable,
			columnId,
			draft,
			user.id,
			onCreated,
			catalogRetry,
			reloadWorkspaces,
			activeWorkspaceId,
		],
	);

	return {
		target,
		setTarget,
		unavailable,
		draft,
		dispatchMetadata,
		columns,
		reloadColumns: () => {
			setFieldErrors(({ columnId: _error, ...rest }) => rest);
			reloadColumns();
		},
		columnId,

		boardAvailable,
		canSubmit,
		pending,
		fieldErrors,
		error,
		submit,
	};
}
