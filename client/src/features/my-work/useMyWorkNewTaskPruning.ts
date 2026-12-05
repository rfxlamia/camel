import { useEffect } from "react";
import type { TaskMetadataCatalogs } from "../../shared/TaskMetadataCatalogProvider";
import type {
	TaskMetadataAction,
	TaskMetadataDraft,
} from "../../shared/taskMetadataDraft";

type Entry<T> = { status: string; items?: T[] };

const byId = (item: { id: number }) => item.id;

/** Ids present in a settled catalog; null while loading or failed (unknown). */
function settledIds<T>(
	entry: Entry<T>,
	idOf: (item: T) => number,
): Set<number> | null {
	if (entry.status === "empty") return new Set();
	if (entry.status === "ready" && entry.items) {
		return new Set(entry.items.map(idOf));
	}
	return null;
}

/**
 * Drops draft selections (labels, assignees, priority, project/phase) whose ids
 * are no longer in a settled catalog, e.g. after a failed create refreshed it.
 * The dialog owns this so the title and other selections stay untouched.
 */
export function useMyWorkNewTaskPruning(
	catalogs: TaskMetadataCatalogs,
	draft: TaskMetadataDraft,
	dispatch: (action: TaskMetadataAction) => void,
) {
	const { label, assignee, priority, project } = catalogs;
	const { labelIds, assigneeIds, priorityId, projectId, phaseId } = draft;

	useEffect(() => {
		const known = settledIds(label, byId);
		if (!known) return;
		for (const id of labelIds) {
			if (!known.has(id)) dispatch({ type: "toggleLabel", id });
		}
	}, [label, labelIds, dispatch]);

	useEffect(() => {
		const known = settledIds(assignee, (m) => m.userId);
		if (!known) return;
		for (const id of assigneeIds) {
			if (!known.has(id)) dispatch({ type: "toggleAssignee", id });
		}
	}, [assignee, assigneeIds, dispatch]);

	useEffect(() => {
		const known = settledIds(priority, byId);
		if (known && priorityId !== null && !known.has(priorityId)) {
			dispatch({ type: "removeField", field: "priorityId" });
		}
	}, [priority, priorityId, dispatch]);

	useEffect(() => {
		const known = settledIds(project, byId);
		if (!known || projectId === null) return;
		if (!known.has(projectId)) {
			dispatch({ type: "removeField", field: "projectId" });
			return;
		}
		const phases =
			project.status === "ready"
				? (project.items.find((p) => p.id === projectId)?.phases ?? [])
				: [];
		if (phaseId !== null && !phases.some((p) => p.id === phaseId)) {
			dispatch({ type: "removeField", field: "phaseId" });
		}
	}, [project, projectId, phaseId, dispatch]);
}
