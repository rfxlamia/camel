import { useCallback, useReducer, useRef, useState } from "react";
import { createInitialTaskMetadataDraft } from "../../shared/taskMetadataDraft";
import { useWorkspace } from "../../shared/WorkspaceContext";
import {
	defaultBoardColumnId,
	type NewTaskDestination,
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
			if (destination === "board" && (!boardAvailable || columnId === null)) {
				return null;
			}
			pendingRef.current = true;
			setPending(true);
			setFieldErrors({});
			setError(null);
			try {
				const created = await createTask({
					target,
					destination,
					columnId,
					columnIsDone:
						columns.items.find((c) => c.id === columnId)?.isDone ?? false,
					draft,
					creatorId: user.id,
					input,
				});
				writeRememberedNewTaskTarget(user.id, {
					workspaceId: target.workspaceId,
					destination,
				});
				onCreated(created);
				return created;
			} catch (e) {
				const outcome = await resolveCreateFailure(e, {
					workspaceId: target.workspaceId,
					userId: user.id,
					activeWorkspaceId,
					reloadWorkspaces,
					catalogRetry,
				});
				setFieldErrors(outcome.fieldErrors);
				setError(outcome.error);
				if (outcome.reloadColumns) {
					setColumnId(null);
					reloadColumns();
				}
				if (outcome.retarget) {
					dispatchMetadata({ type: RESET_ALL });
					setColumnId(null);
					setTargetState(outcome.retarget.target);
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
			boardAvailable,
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
