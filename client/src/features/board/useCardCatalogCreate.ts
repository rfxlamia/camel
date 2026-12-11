import { useCallback } from "react";
import { ApiError, api } from "../../api";
import { useTaskMetadataCatalogs } from "../../shared/TaskMetadataCatalogProvider";
import { useWorkspace } from "../../shared/WorkspaceContext";
import type {
	TrackerPhase,
	TrackerProject,
	TrackerVocabulary,
} from "../../types";

const POSITION_GAP = 1024;

/** Keeps the server's 400/409 wording (e.g. a taken name); hides the rest. */
function friendlyError(error: unknown, what: string): Error {
	if (
		error instanceof ApiError &&
		(error.status === 400 || error.status === 409)
	) {
		return new Error(error.message);
	}
	return new Error(`Couldn't create the ${what}. Try again.`);
}

/**
 * Creates projects, phases and labels from a card's pickers, then refreshes
 * the matching catalog without flashing it back to loading.
 */
export function useCardCatalogCreate() {
	const { activeWorkspaceId } = useWorkspace();
	const catalogs = useTaskMetadataCatalogs();
	const { retry } = catalogs;
	const labelEntry = catalogs.label;

	const createProject = useCallback(
		async (name: string): Promise<TrackerProject> => {
			if (activeWorkspaceId === null) throw new Error("No workspace.");
			let created: TrackerProject;
			try {
				created = await api.createTrackerProject(activeWorkspaceId, { name });
			} catch (error) {
				throw friendlyError(error, "project");
			}
			retry("project", { silent: true });
			return created;
		},
		[activeWorkspaceId, retry],
	);

	const createPhase = useCallback(
		async (projectId: number, name: string): Promise<TrackerPhase> => {
			if (activeWorkspaceId === null) throw new Error("No workspace.");
			let created: TrackerPhase;
			try {
				created = await api.createTrackerPhase(activeWorkspaceId, projectId, {
					name,
				});
			} catch (error) {
				throw friendlyError(error, "phase");
			}
			retry("project", { silent: true });
			return created;
		},
		[activeWorkspaceId, retry],
	);

	const createLabel = useCallback(
		async (name: string): Promise<TrackerVocabulary> => {
			if (activeWorkspaceId === null) throw new Error("No workspace.");
			const positions =
				labelEntry.status === "ready"
					? labelEntry.items.map((l) => l.position)
					: [];
			const position =
				positions.length > 0
					? Math.max(...positions) + POSITION_GAP
					: POSITION_GAP;
			let created: TrackerVocabulary;
			try {
				created = await api.createTrackerVocabulary(activeWorkspaceId, {
					kind: "label",
					name,
					position,
				});
			} catch (error) {
				throw friendlyError(error, "label");
			}
			retry("label", { silent: true });
			return created;
		},
		[activeWorkspaceId, retry, labelEntry],
	);

	return { createProject, createPhase, createLabel };
}
