import { useState } from "react";
import { ApiError, api } from "../../api";
import { refusalMessage } from "../../shared/apiRequest";
import type { ShowToast } from "../../shared/ToastContext";
import type { ProjectDeletionChoices } from "./projectDeletion";
import { refusalReason } from "./projectSaveError";
import type { PhaseEditorValues } from "./TrackerPhaseEditor";
import type { TrackerPhase, TrackerProject } from "./trackerTypes";
import { useTrackerPhaseCompletion } from "./useTrackerPhaseCompletion";
import type { TrackerProjectData } from "./useTrackerProjectData";

export interface UseTrackerProjectActionsOptions {
	workspaceId: number | null;
	project: TrackerProject | undefined;
	showToast: ShowToast;
	navigate: (to: string) => void;
	loadData: () => Promise<unknown>;
	showRefusal: TrackerProjectData["showRefusal"];
	updateProjectInState: TrackerProjectData["updateProjectInState"];
	updatePhaseInState: TrackerProjectData["updatePhaseInState"];
	appendPhaseInState: TrackerProjectData["appendPhaseInState"];
}

/** Project rename/delete and phase create/edit/delete for one project page. */
export function useTrackerProjectActions({
	workspaceId,
	project,
	showToast,
	navigate,
	loadData,
	showRefusal,
	updateProjectInState,
	updatePhaseInState,
	appendPhaseInState,
}: UseTrackerProjectActionsOptions) {
	const completion = useTrackerPhaseCompletion({
		workspaceId,
		updatePhaseInState,
		loadData,
	});
	const [renamingProject, setRenamingProject] = useState(false);
	const [projectNameDraft, setProjectNameDraft] = useState("");
	const [projectDeleteOpen, setProjectDeleteOpen] = useState(false);
	const [phaseCreateOpen, setPhaseCreateOpen] = useState(false);
	const [editingPhaseId, setEditingPhaseId] = useState<number | null>(null);
	const [deletingPhaseId, setDeletingPhaseId] = useState<number | null>(null);
	const [phaseEditorError, setPhaseEditorError] = useState<string | null>(null);
	const [phaseEditorSubmitting, setPhaseEditorSubmitting] = useState(false);

	const startRenameProject = () => {
		if (!project) return;
		setProjectNameDraft(project.name);
		setRenamingProject(true);
	};

	const saveProjectRename = async () => {
		if (workspaceId === null || !project || !projectNameDraft.trim()) return;
		try {
			const updated = await api.updateTrackerProject(workspaceId, project.id, {
				name: projectNameDraft.trim(),
				version: project.version,
			});
			updateProjectInState(updated);
			setRenamingProject(false);
		} catch (err) {
			if (err instanceof ApiError && err.code === "version_conflict") {
				showToast(
					"Someone else updated this project first — refreshed.",
					"warning",
				);
				await loadData();
				setRenamingProject(false);
			} else if (refusalReason(err) !== null) {
				setRenamingProject(false);
				await showRefusal(err);
			} else {
				showToast(
					"Couldn't rename the project. Check your connection and try again.",
					"error",
				);
			}
		}
	};

	/** Throws `project_delete`: the dialog then reads the preview again. */
	const confirmDeleteProject = async (choices?: ProjectDeletionChoices) => {
		if (workspaceId === null || !project) return;
		try {
			await api.deleteTrackerProject(workspaceId, project.id, choices);
			navigate("/projects");
		} catch (err) {
			if (refusalReason(err) !== null) {
				setProjectDeleteOpen(false);
				await showRefusal(err);
				return;
			}
			if (err instanceof ApiError) {
				if (err.code === "project_delete") throw err;
				// Another column or a fix elsewhere gets past these.
				const reason =
					refusalMessage(err) ?? (err.status === 400 ? err.message : null);
				if (reason !== null) {
					showToast(reason, "error");
					return;
				}
			}
			showToast(
				"Couldn't delete the project. Check your connection and try again.",
				"error",
			);
		}
	};

	const openPhaseCreate = () => {
		setEditingPhaseId(null);
		setPhaseEditorError(null);
		setPhaseCreateOpen(true);
	};

	const startEditPhase = (phaseId: number) => {
		setPhaseCreateOpen(false);
		setPhaseEditorError(null);
		setEditingPhaseId(phaseId);
	};

	const closePhaseEditor = () => {
		setPhaseCreateOpen(false);
		setEditingPhaseId(null);
		setPhaseEditorError(null);
	};

	/** Shows a refused save in the form, which keeps what was typed. */
	const showPhaseRefusal = async (err: unknown) => {
		const reason = refusalReason(err);
		if (reason === null) return false;
		setPhaseEditorError(reason);
		await loadData();
		return true;
	};

	const submitPhaseCreate = async (values: PhaseEditorValues) => {
		if (workspaceId === null || !project) return;
		setPhaseEditorSubmitting(true);
		setPhaseEditorError(null);
		try {
			const body: {
				name: string;
				subtitle?: string;
				startDate?: string;
				endDate?: string;
			} = { name: values.name };
			if (values.subtitle) body.subtitle = values.subtitle;
			if (values.startDate) body.startDate = values.startDate;
			if (values.endDate) body.endDate = values.endDate;
			const created = await api.createTrackerPhase(
				workspaceId,
				project.id,
				body,
			);
			appendPhaseInState(created);
			closePhaseEditor();
		} catch (err) {
			if (await showPhaseRefusal(err)) return;
			if (
				err instanceof ApiError &&
				(err.status === 400 || err.status === 409)
			) {
				setPhaseEditorError(err.message);
			} else {
				setPhaseEditorError("Could not create the phase. Try again.");
			}
		} finally {
			setPhaseEditorSubmitting(false);
		}
	};

	const submitPhaseUpdate = async (
		phase: TrackerPhase,
		values: PhaseEditorValues,
	) => {
		if (workspaceId === null) return;
		setPhaseEditorSubmitting(true);
		setPhaseEditorError(null);
		try {
			const patch: {
				name: string;
				version: number;
				startDate?: string | null;
				endDate?: string | null;
			} = { name: values.name, version: phase.version };
			const hadStart = phase.startDate != null;
			const hadEnd = phase.endDate != null;
			const hasStart = values.startDate !== "";
			const hasEnd = values.endDate !== "";
			if (hasStart || hasEnd || hadStart || hadEnd) {
				patch.startDate = values.startDate || null;
				patch.endDate = values.endDate || null;
			}
			const updated = await api.updateTrackerPhase(
				workspaceId,
				phase.id,
				patch,
			);
			if (updated) {
				updatePhaseInState(updated);
			}
			closePhaseEditor();
		} catch (err) {
			if (await showPhaseRefusal(err)) return;
			if (err instanceof ApiError && err.code === "version_conflict") {
				showToast(
					"Someone else updated this phase first — refreshed.",
					"warning",
				);
				await loadData();
				closePhaseEditor();
			} else if (err instanceof ApiError && err.status === 400) {
				setPhaseEditorError(err.message);
			} else {
				setPhaseEditorError("Could not save the phase. Try again.");
			}
		} finally {
			setPhaseEditorSubmitting(false);
		}
	};

	const confirmDeletePhase = async () => {
		if (workspaceId === null || deletingPhaseId === null) return;
		try {
			await api.deleteTrackerPhase(workspaceId, deletingPhaseId);
			setDeletingPhaseId(null);
			await loadData();
		} catch (err) {
			if (refusalReason(err) !== null) {
				setDeletingPhaseId(null);
				await showRefusal(err);
				return;
			}
			showToast(
				"Couldn't delete the phase. Check your connection and try again.",
				"error",
			);
		}
	};

	return {
		renamingProject,
		setRenamingProject,
		projectNameDraft,
		setProjectNameDraft,
		projectDeleteOpen,
		setProjectDeleteOpen,
		phaseCreateOpen,
		editingPhaseId,
		deletingPhaseId,
		setDeletingPhaseId,
		phaseEditorError,
		phaseEditorSubmitting,
		startRenameProject,
		saveProjectRename,
		confirmDeleteProject,
		openPhaseCreate,
		startEditPhase,
		closePhaseEditor,
		submitPhaseCreate,
		submitPhaseUpdate,
		confirmDeletePhase,
		...completion,
	};
}

export type TrackerProjectActions = ReturnType<typeof useTrackerProjectActions>;
