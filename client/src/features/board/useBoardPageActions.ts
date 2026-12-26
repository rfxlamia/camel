import { useCallback, useState } from "react";
import { ApiError, api } from "../../api";
import { refusalMessage } from "../../shared/apiRequest";
import type { useShowToast } from "../../shared/ToastContext";
import type { BoardCreatePayload } from "../../shared/taskCreateContracts";
import { putCardInSprint } from "../../shared/workItemMutations";
import type { useBoard } from "./BoardContext";
import type { Card, ColumnPatch } from "./boardTypes";
import type { DeletionConfirmation } from "./columnDeletion";
import { watchColumnCards } from "./columnFollowUp";
import { BACKLOG_CHANGED_MESSAGE, NO_BACKLOG_MESSAGE } from "./taskBacklog";
import type { WorkspaceTemplate } from "./templates";

export function useBoardPageActions({
	activeWorkspaceId,
	board,
	showToast,
	projectId,
	epicId,
	sprintId,
}: {
	activeWorkspaceId: number | null;
	board: ReturnType<typeof useBoard>;
	showToast: ReturnType<typeof useShowToast>;
	/** A project Board's project (#480): new tasks join it unless one is picked. */
	projectId?: number;
	/** The Epic that Board is filtered to: new tasks of the project join it. */
	epicId?: number;
	/** The same for the sprint it is filtered to (#409). */
	sprintId?: number;
}) {
	const { cancelScheduledRefresh, columns, refresh } = board;
	const [pickerState, setPickerState] = useState<
		"idle" | "loading" | "success"
	>("idle");
	const [startBlank, setStartBlank] = useState(false);
	const onAddCard = useCallback(
		async (payload: BoardCreatePayload) => {
			if (activeWorkspaceId === null) return;
			const joinsProject = projectId !== undefined && payload.projectId == null;
			// Otherwise the new card would be hidden at once.
			const inProject =
				projectId !== undefined &&
				(joinsProject || payload.projectId === projectId);
			const joinsEpic = epicId !== undefined && inProject;
			let created: Card;
			try {
				cancelScheduledRefresh();
				created = await api.createCard(activeWorkspaceId, {
					...payload,
					...(joinsProject && { projectId }),
					...(joinsEpic && { epicId }),
				});
			} catch (err) {
				// The composer has no chip for a project it did not pick.
				if (
					joinsProject &&
					err instanceof ApiError &&
					err.fieldErrors?.projectId
				) {
					showToast(
						"Couldn't add the card to this project. Reload the page and try again.",
						"error",
					);
					throw err;
				}
				// Nor one for the Epic, for example when it was deleted.
				if (err instanceof ApiError && err.fieldErrors?.epicId) {
					showToast(err.fieldErrors.epicId, "error");
					throw err;
				}
				// Field errors the composer can show stay inline, with no
				// connection toast (#461). dueDate is the exception: date
				// fields have options: [], so TaskTitleEditor builds no chip
				// and nothing is marked invalid. A dueDate-only 400 still toasts.
				if (
					err instanceof ApiError &&
					err.status === 400 &&
					err.fieldErrors &&
					Object.keys(err.fieldErrors).some((key) => key !== "dueDate")
				)
					throw err;
				if (err instanceof ApiError && err.status === 409) {
					// The Backlog role changed under a stale composer (#426), or
					// while the server waited for its lock (#420).
					const message = err.message.trim().toLowerCase();
					const known = [NO_BACKLOG_MESSAGE, BACKLOG_CHANGED_MESSAGE].find(
						(m) => m.toLowerCase() === message,
					);
					showToast(
						known ??
							refusalMessage(err) ??
							"WIP limit reached — finish something first.",
						"warning",
					);
					// Submit cancelled any scheduled refresh; run one so the
					// composer and New task show the current Backlog (#440).
					void refresh();
				} else {
					showToast(
						"Couldn't add the card. Check your connection and try again.",
						"error",
					);
				}
				throw err;
			}
			if (sprintId !== undefined && inProject) {
				try {
					await putCardInSprint(activeWorkspaceId, created, sprintId);
				} catch (err) {
					// The card exists, so the composer must not offer it again.
					const reason = err instanceof ApiError ? ` ${err.message}` : "";
					showToast(
						`Card created, but not in the sprint you filter by.${reason}`,
						"warning",
					);
				}
			}
			try {
				await refresh();
			} catch {
				showToast(
					"Card created, but the board couldn't refresh — retrying in the background.",
					"warning",
				);
				void refresh();
			}
		},
		[
			activeWorkspaceId,
			cancelScheduledRefresh,
			projectId,
			epicId,
			sprintId,
			refresh,
			showToast,
		],
	);

	const onUpdateColumn = useCallback(
		async (id: number, patch: ColumnPatch) => {
			if (activeWorkspaceId === null) return;
			cancelScheduledRefresh();
			const column = columns?.find((col) => col.id === id);
			// The settings form sends `isDone` with every save.
			const followUp =
				patch.isDone && !column?.isDone
					? await watchColumnCards(activeWorkspaceId, column, "done")
					: undefined;
			try {
				await api.updateColumn(activeWorkspaceId, id, patch);
				followUp?.();
				await refresh();
			} catch (err) {
				showToast(
					refusalMessage(err) ?? "Couldn't update the column. Try again.",
					"error",
				);
			}
		},
		[activeWorkspaceId, cancelScheduledRefresh, columns, refresh, showToast],
	);

	const onDeleteColumn = useCallback(
		async (id: number, confirmation?: DeletionConfirmation) => {
			if (activeWorkspaceId === null) return;
			cancelScheduledRefresh();
			const intoDone = columns?.find(
				(col) => col.id === confirmation?.toColumnId,
			)?.isDone;
			const followUp = await watchColumnCards(
				activeWorkspaceId,
				columns?.find((col) => col.id === id),
				"deleted",
				intoDone ? new Set(confirmation?.moveCardIds) : undefined,
			);
			try {
				await api.deleteColumn(activeWorkspaceId, id, confirmation);
			} catch (err) {
				// The dialog says why and stays open. A refusal means that the board
				// may have changed, and its refresh was cancelled above.
				void Promise.resolve(refresh()).catch(() => undefined);
				throw err;
			}
			showToast("Column deleted", "success");
			followUp();
			try {
				await refresh();
			} catch {
				// Deletion succeeded; only the refresh failed. Avoid a contradictory
				// "deleted + couldn't delete" pair of toasts.
				showToast(
					"Column deleted, but the board couldn't refresh — retrying in the background.",
					"warning",
				);
				void refresh();
			}
		},
		[activeWorkspaceId, cancelScheduledRefresh, columns, refresh, showToast],
	);

	const onAddColumn = useCallback(
		async (title: string) => {
			if (activeWorkspaceId === null) return;
			try {
				cancelScheduledRefresh();
				// A new column joins the workflow on screen (#472).
				const owner = columns?.[0]?.projectId;
				await api.createColumn(
					activeWorkspaceId,
					title,
					...(owner ? ([owner] as const) : []),
				);
				await refresh();
			} catch (err) {
				showToast(
					refusalMessage(err) ??
						"Couldn't add the column. Check your connection and try again.",
					"error",
				);
				void refresh();
			}
		},
		[activeWorkspaceId, cancelScheduledRefresh, columns, refresh, showToast],
	);

	const onStartBlank = useCallback(() => {
		setStartBlank(true);
	}, []);

	const onApplyTemplate = useCallback(
		async (template: WorkspaceTemplate) => {
			if (activeWorkspaceId === null) return;
			setPickerState("loading");
			try {
				cancelScheduledRefresh();
				await api.applyTemplate(activeWorkspaceId, {
					templateName: template.name,
					columns: template.columns,
				});
				setPickerState("success");
				window.setTimeout(() => {
					void refresh().then(() => setPickerState("idle"));
				}, 2000);
			} catch (err) {
				if (err instanceof ApiError && err.status === 409) {
					await refresh();
					setPickerState("idle");
				} else {
					showToast(
						"Couldn't apply the template. Check your connection and try again.",
						"error",
					);
					setPickerState("idle");
				}
			}
		},
		[activeWorkspaceId, cancelScheduledRefresh, refresh, showToast],
	);

	return {
		onAddCard,
		onAddColumn,
		onApplyTemplate,
		onDeleteColumn,
		onStartBlank,
		onUpdateColumn,
		pickerState,
		startBlank,
	};
}
