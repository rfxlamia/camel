import { useRef, useState } from "react";
import { ApiError } from "../../api";
import { refusalMessage } from "../../shared/apiRequest";
import { writeWithCardVersion } from "../../shared/cardVersionRegistry";
import type { ShowToast } from "../../shared/ToastContext";
import { isCompleted } from "../../shared/trackerRollup";
import {
	moveTaskInSprint,
	updateWorkItem,
	updateWorkItemStatus,
} from "../../shared/workItemMutations";
import { failureStatus, isVersionConflict } from "./projectSaveError";
import {
	buildDraftPatch,
	type ItemPropertyPatch,
	resolvePropertyPatch,
	scheduleEnd,
} from "./trackerDetailPatch";
import type { WorkItem } from "./trackerTypes";
import { moveError, TASK_CHANGED } from "./useTaskPlanning";
import type { TrackerDetailData } from "./useTrackerDetailData";

export interface UseTrackerDetailEditingOptions {
	workspaceId: number | null;
	showToast: ShowToast;
	refreshTrackerList: () => void;
	data: TrackerDetailData;
}

const CONFLICT_MESSAGE =
	"Someone else updated this tracker item first — refreshed.";
const SAVE_FAILED_MESSAGE =
	"Couldn't save the tracker item. Check your connection and try again.";

/**
 * Property picks and draft saves for the detail page. They share one queue:
 * each PATCH carries a version, so two in flight would make the second conflict.
 * That version also counts this client's own checklist writes to the item.
 */
export function useTrackerDetailEditing({
	workspaceId,
	showToast,
	refreshTrackerList,
	data,
}: UseTrackerDetailEditingOptions) {
	const [saving, setSaving] = useState(false);
	const [saveError, setSaveError] = useState<string | null>(null);
	const mutationChainRef = useRef<Promise<void>>(Promise.resolve());
	const { item, itemRef, draft } = data;

	const enqueueMutation = (task: () => Promise<void>) => {
		mutationChainRef.current = mutationChainRef.current
			.catch(() => {
				// Prior task failed; the queue must stay usable.
			})
			.then(task);
	};

	const reloadAfterConflict = async () => {
		showToast(CONFLICT_MESSAGE, "warning");
		try {
			await data.loadItem();
		} catch {
			// Refresh failure must not break the mutation queue.
		}
		// Last, because the reload itself can overtake the draft.
		data.acceptOvertaken();
	};

	/** Shows the stored item; loads from before the write are older than it. */
	const showWritten = async (updated: WorkItem, loadGen: number) => {
		data.applyItem(updated);
		data.supersedeLoadsSince(loadGen);
		await data.refreshChangelog(updated.key);
		refreshTrackerList();
	};

	// Properties commit on pick, matching the list row. The returned item moves
	// the version forward so a later title save does not hit a phantom conflict.
	const changeProperty = (patch: ItemPropertyPatch) => {
		if (workspaceId === null) return;
		enqueueMutation(async () => {
			const current = itemRef.current;
			if (!current) return;
			const loadGen = data.writeStart();
			try {
				const resolved = resolvePropertyPatch(patch, current);
				const { statusId, ...rest } = resolved;
				const updated = await writeWithCardVersion(
					current.id,
					current.version,
					(version = current.version) =>
						statusId !== undefined && typeof statusId === "number"
							? updateWorkItemStatus(workspaceId, current, statusId, version)
							: updateWorkItem(workspaceId, current, {
									...rest,
									version,
								} as Parameters<typeof updateWorkItem>[2]),
				);
				await showWritten(updated, loadGen);
			} catch (err) {
				if (err instanceof ApiError && err.code === "version_conflict") {
					await reloadAfterConflict();
					return;
				}
				showToast(
					refusalMessage(err) ??
						(err instanceof ApiError && err.status === 400
							? err.message
							: SAVE_FAILED_MESSAGE),
					"error",
				);
			}
		});
	};

	/** Puts the Task into a sprint or, with `null`, into none (#409). */
	const moveToSprint = (sprintId: number | null, seenCompleted: boolean) => {
		if (workspaceId === null) return;
		enqueueMutation(async () => {
			const current = itemRef.current;
			if (!current) return;
			const fromSprintId = current.sprintId ?? null;
			if (fromSprintId === sprintId) return;
			// Leaving a sprint means something else for a completed Task, and it may
			// have been completed or reopened while this move waited.
			if (sprintId === null && isCompleted(current) !== seenCompleted) {
				showToast(TASK_CHANGED, "error");
				return;
			}
			const loadGen = data.writeStart();
			try {
				const updated = await writeWithCardVersion(
					current.id,
					current.version,
					(version = current.version) =>
						moveTaskInSprint(workspaceId, current, {
							version,
							sprintId,
							fromSprintId,
						}),
				);
				await showWritten(updated, loadGen);
			} catch (err) {
				showToast(moveError(err), "error");
				const status = failureStatus(err);
				if (status < 400 || status >= 500) return;
				await data.reloadAll();
				if (isVersionConflict(err)) data.acceptOvertaken();
			}
		});
	};

	const dirty =
		item !== null &&
		(draft.title !== item.title ||
			draft.description !== (item.description ?? "") ||
			draft.startDate !== (item.startDate ?? "") ||
			draft.endDate !== (scheduleEnd(item) ?? ""));

	// Plain per-render function on purpose: it snapshots the current draft.
	const handleSave = () => {
		const current = itemRef.current;
		if (workspaceId === null || !current || !draft.title.trim()) return;
		const snapshot = { ...draft };
		setSaving(true);
		enqueueMutation(async () => {
			const loadGen = data.writeStart();
			try {
				const latest = itemRef.current;
				if (!latest) return;
				const updated = await writeWithCardVersion(
					latest.id,
					data.draftVersion(snapshot, latest),
					(version = latest.version) =>
						updateWorkItem(workspaceId, latest, {
							...buildDraftPatch(snapshot, latest),
							version,
						}),
				);
				data.rebaseAfterSave(updated, snapshot);
				data.supersedeLoadsSince(loadGen);
				await data.refreshChangelog(updated.key);
				refreshTrackerList();
				setSaveError(null);
				showToast("Tracker item saved", "success");
			} catch (err) {
				if (err instanceof ApiError && err.code === "version_conflict") {
					await reloadAfterConflict();
					return;
				}
				if (err instanceof ApiError && err.status === 400) {
					setSaveError(err.message);
					return;
				}
				showToast(refusalMessage(err) ?? SAVE_FAILED_MESSAGE, "error");
			} finally {
				setSaving(false);
			}
		});
	};

	const discardDraft = () => {
		const current = itemRef.current;
		if (!current) return;
		data.resetToItem(current);
		setSaveError(null);
	};

	return {
		saving,
		saveError,
		dirty,
		changeProperty,
		moveToSprint,
		handleSave,
		discardDraft,
	};
}
