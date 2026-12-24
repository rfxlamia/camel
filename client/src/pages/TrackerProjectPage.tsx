import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { BoardPageSurface, useBoard } from "../features/board";
import {
	readCollapsedPhases,
	TrackerCreateModal,
	TrackerNoManagerHint,
	TrackerProjectConfirmDialogs,
	TrackerPlanningPanel,
	TrackerProjectDialogs,
	TrackerProjectHeader,
	TrackerProjectList,
	TrackerProjectNotice,
	TrackerProjectToolbar,
	TrackerTimelinePanel,
	useProjectEpicFilter,
	useProjectEpics,
	useProjectPanel,
	useProjectView,
	useTrackerProjectActions,
	useTrackerProjectData,
	useTrackerProjectIcon,
	writeCollapsedPhases,
} from "../features/tracker";
import { useShowToast } from "../shared/ToastContext";
import { useWorkspace } from "../shared/WorkspaceContext";

export default function TrackerProjectPage() {
	const { projectId: projectIdParam } = useParams<{ projectId: string }>();
	const navigate = useNavigate();
	const { activeWorkspaceId } = useWorkspace();
	const [view, setView] = useProjectView();
	const board = useBoard();
	const { subscribeTrackerEvents, subscribeCardEvents } = board;
	const showToast = useShowToast();
	const [collapsedKeys, setCollapsedKeys] = useState<Set<string>>(new Set());
	/** Where a new task starts; null while the dialog is closed. */
	const [createIn, setCreateIn] = useState<{
		phaseId: number | null;
		epicId?: number;
	} | null>(null);
	const collapsedKeysRef = useRef(collapsedKeys);
	collapsedKeysRef.current = collapsedKeys;

	const projectId = Number(projectIdParam);
	const projectIdValid = Number.isInteger(projectId) && projectId > 0;

	useEffect(() => {
		if (!projectIdValid) return;
		setCollapsedKeys(readCollapsedPhases(projectId));
	}, [projectId, projectIdValid]);

	const data = useTrackerProjectData({
		workspaceId: activeWorkspaceId,
		projectId: projectIdValid ? projectId : null,
		showToast,
		subscribeTrackerEvents,
		subscribeCardEvents,
	});
	const { project, projectItems, statuses, priorities, loadData } = data;

	const epics = useProjectEpics(activeWorkspaceId, project);
	const epicFilter = useProjectEpicFilter(
		epics,
		projectItems,
		data.itemsByPhase,
	);

	const { panel, showPanel } = useProjectPanel(
		projectId,
		project !== undefined && !data.loadError,
	);

	const actions = useTrackerProjectActions({
		workspaceId: activeWorkspaceId,
		project,
		showToast,
		navigate,
		loadData,
		showRefusal: data.showRefusal,
		updateProjectInState: data.updateProjectInState,
		updatePhaseInState: data.updatePhaseInState,
		appendPhaseInState: data.appendPhaseInState,
	});

	const iconActions = useTrackerProjectIcon({
		workspaceId: activeWorkspaceId,
		project,
		showToast,
		loadData,
		showRefusal: data.showRefusal,
		updateProjectInState: data.updateProjectInState,
	});

	const togglePhase = (key: string) => {
		if (!projectIdValid) return;
		const next = new Set(collapsedKeysRef.current);
		if (next.has(key)) next.delete(key);
		else next.add(key);
		writeCollapsedPhases(projectId, next);
		setCollapsedKeys(next);
	};

	const openCreateTask = (phaseId: number | null, epicId?: number) =>
		setCreateIn({ phaseId, epicId });

	if (activeWorkspaceId === null) return null;

	if (!projectIdValid) {
		return (
			<TrackerProjectNotice
				kind="not-found"
				onAction={() => navigate("/projects")}
			/>
		);
	}

	if (data.loadError) {
		return (
			<TrackerProjectNotice
				kind="load-error"
				onAction={() => void loadData()}
			/>
		);
	}

	if (data.loading && !data.loadSucceeded) {
		return (
			<p className="px-4 py-8 text-center text-neutral-500 text-sm md:px-6">
				Loading…
			</p>
		);
	}

	if (data.loadSucceeded && !project) {
		return (
			<TrackerProjectNotice
				kind="not-found"
				onAction={() => navigate("/projects")}
			/>
		);
	}

	if (!project) return null;

	return (
		<div
			className={`flex flex-col ${view === "board" ? "h-full" : "min-h-full"}`}
		>
			<TrackerProjectHeader
				project={project}
				items={projectItems}
				renaming={actions.renamingProject}
				nameDraft={actions.projectNameDraft}
				onStartRename={actions.startRenameProject}
				onCancelRename={() => actions.setRenamingProject(false)}
				onSaveRename={actions.saveProjectRename}
				onNameDraftChange={actions.setProjectNameDraft}
				onOpenDelete={() => actions.setProjectDeleteOpen(true)}
				onOpenIcon={iconActions.openIconDialog}
				onOpenSettings={() => showPanel("settings")}
			/>

			<TrackerNoManagerHint
				project={project}
				onAppoint={() => showPanel("settings")}
			/>

			{/* On the Board view the Board below takes the free height. */}
			<div
				className={`@container/project flex flex-col ${view === "board" ? "" : "grow"}`}
			>
				<div
					className={`grid grid-cols-1 items-center @min-[48rem]/project:grid-cols-[auto_minmax(0,1fr)] ${view === "list" || view === "planning" ? "grow grid-rows-[auto_1fr]" : ""}`}
				>
					<TrackerProjectToolbar
						view={view}
						onViewChange={setView}
						epics={epics}
						epicFilter={epicFilter}
						hasTasks={projectItems.length > 0}
						onAddTask={() => openCreateTask(null, epicFilter.epic?.id)}
					/>

					{view === "timeline" && (
						<TrackerTimelinePanel
							workspaceId={activeWorkspaceId}
							project={project}
							itemsByPhase={epicFilter.itemsByPhase}
							allItemsByPhase={data.itemsByPhase}
							onOpenItem={(item) => navigate(`/tracker/${item.key}`)}
							onReschedule={data.rescheduleItem}
							onRefused={data.showRefusal}
							onReload={loadData}
						/>
					)}
					{view === "planning" && (
						<TrackerPlanningPanel
							key={project.id}
							workspaceId={activeWorkspaceId}
							project={project}
							itemsByPhase={data.itemsByPhase}
							statuses={statuses}
							epics={epics}
							onAddTask={(epicId) => openCreateTask(null, epicId)}
						/>
					)}
					{view === "list" && (
						<div className="col-span-full flex min-w-0 flex-col self-stretch">
							<TrackerProjectList
								project={project}
								data={data}
								epics={epics}
								epicFilter={epicFilter}
								actions={actions}
								collapsedKeys={collapsedKeys}
								onToggleGroup={togglePhase}
								onAddTask={openCreateTask}
							/>
						</div>
					)}
				</div>
			</div>

			{view === "board" && (
				<div className="min-h-96 flex-1">
					<BoardPageSurface
						key={project.id}
						board={board}
						project={{
							id: project.id,
							epic: epicFilter.filter,
							unplaced: epicFilter.items.filter((i) => i.source === "tracker"),
						}}
					/>
				</div>
			)}

			<TrackerProjectConfirmDialogs
				project={project}
				taskCount={projectItems.length}
				actions={actions}
			/>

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
					workspaceId={activeWorkspaceId}
					project={project}
					members={data.editors.catalogs.members}
					membersLoadState={data.editors.catalogs.membersLoadState}
					onUpdated={data.updateProjectInState}
					onReload={loadData}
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

			{createOpen && (
			<TrackerProjectDialogs
				workspaceId={activeWorkspaceId}
				project={project}
				taskCount={projectItems.length}
				epics={epics}
				data={data}
				actions={actions}
				iconActions={iconActions}
				panel={panel}
				showPanel={showPanel}
			/>

			{createIn && (
				<TrackerCreateModal
					workspaceId={activeWorkspaceId}
					statuses={statuses}
					priorities={priorities}
					defaultProjectId={project.id}
					defaultPhaseId={createIn.phaseId}
					defaultEpicId={createIn.epicId}
					onClose={() => setCreateIn(null)}
					onCreated={() => void loadData()}
				/>
			)}
		</div>
	);
}
