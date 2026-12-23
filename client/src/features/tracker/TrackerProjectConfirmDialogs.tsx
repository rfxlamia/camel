import TrackerConfirmDialog from "./TrackerConfirmDialog";
import type { TrackerProject } from "./trackerTypes";
import type { TrackerProjectActions } from "./useTrackerProjectActions";

function releasedTaskMessage(count: number): string {
	const noun = count === 1 ? "task" : "tasks";
	return `${count} ${noun} will be released to the unassigned list`;
}

interface Props {
	project: TrackerProject;
	taskCount: number;
	actions: TrackerProjectActions;
}

/** Asks before deleting the open project or one of its phases. */
export function TrackerProjectConfirmDialogs({
	project,
	taskCount,
	actions,
}: Props) {
	const { deletingPhaseId } = actions;
	const deletingPhase = project.phases.find(
		(phase) => phase.id === deletingPhaseId,
	);
	return (
		<>
			{actions.projectDeleteOpen && (
				<TrackerConfirmDialog
					ariaLabel="Confirm delete project"
					title="Delete this project?"
					description={releasedTaskMessage(taskCount)}
					onCancel={() => actions.setProjectDeleteOpen(false)}
					onConfirm={actions.confirmDeleteProject}
				/>
			)}
			{deletingPhaseId !== null && (
				<TrackerConfirmDialog
					ariaLabel="Confirm delete phase"
					title={`Delete phase “${deletingPhase?.name ?? ""}”?`}
					description="Tasks in this phase will move to No phase."
					onCancel={() => actions.setDeletingPhaseId(null)}
					onConfirm={actions.confirmDeletePhase}
				/>
			)}
		</>
	);
}
