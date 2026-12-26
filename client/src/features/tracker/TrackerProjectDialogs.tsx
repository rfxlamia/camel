import { useShowToast } from "../../shared/ToastContext";
import { ProjectDeleteDialog } from "./ProjectDeleteDialog";
import TrackerConfirmDialog from "./TrackerConfirmDialog";
import { TrackerMilestoneNotice } from "./TrackerMilestoneNotice";
import TrackerProjectIconDialog from "./TrackerProjectIconDialog";
import TrackerProjectSettingsDialog from "./TrackerProjectSettingsDialog";
import { TrackerProjectTour } from "./TrackerProjectTour";
import type { TrackerProject } from "./trackerTypes";
import type { useProjectPanel } from "./useProjectPanel";
import type { TrackerProjectActions } from "./useTrackerProjectActions";
import type { TrackerProjectData } from "./useTrackerProjectData";
import type { useTrackerProjectIcon } from "./useTrackerProjectIcon";

interface Props extends ReturnType<typeof useProjectPanel> {
	workspaceId: number;
	project: TrackerProject;
	data: TrackerProjectData;
	actions: TrackerProjectActions;
	iconActions: ReturnType<typeof useTrackerProjectIcon>;
}

/** What can open on top of a project page, except creating a task. */
export function TrackerProjectDialogs({
	workspaceId,
	project,
	data,
	actions,
	iconActions,
	panel,
	showPanel,
}: Props) {
	const showToast = useShowToast();
	const { deletingPhaseId } = actions;
	const deletingPhase = deletingPhaseId
		? project.phases.find((phase) => phase.id === deletingPhaseId)
		: undefined;

	return (
		<>
			{actions.projectDeleteOpen && (
				<ProjectDeleteDialog
					workspaceId={workspaceId}
					project={project}
					onReload={data.loadData}
					onClose={() => actions.setProjectDeleteOpen(false)}
				/>
			)}

			{iconActions.iconDialogOpen && (
				<TrackerProjectIconDialog
					icon={project.icon}
					saving={iconActions.savingIcon}
					onSave={iconActions.saveIcon}
					onClose={iconActions.closeIconDialog}
				/>
			)}

			{panel === "settings" && (
				<TrackerProjectSettingsDialog
					workspaceId={workspaceId}
					project={project}
					members={data.editors.catalogs.members}
					membersLoadState={data.editors.catalogs.membersLoadState}
					onUpdated={data.updateProjectInState}
					onReload={data.loadData}
					onStartTour={() => showPanel("tour")}
					onClose={() => showPanel(null)}
				/>
			)}

			{panel === "tour" && (
				<TrackerProjectTour
					canManage={project.canManage ?? false}
					onEnd={() => showPanel(null)}
					onFailed={() => {
						showPanel(null);
						showToast(
							"Couldn't open the tour. Reload the page and try again.",
							"error",
						);
					}}
				/>
			)}

			<TrackerMilestoneNotice
				workspaceId={workspaceId}
				project={project}
				paused={panel !== null}
				onConverted={data.loadData}
			/>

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
