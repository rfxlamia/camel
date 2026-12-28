import { useState } from "react";
import { useParams } from "react-router";
import { BoardPageSurface, useBoard } from "../features/board";
import {
	ArchivedProjectNotice,
	ConvertProvider,
	ListEditorContext,
	ProjectOverview,
	ProjectReports,
	projectBoardFilters,
	TrackerCreateModal,
	TrackerNoManagerHint,
	TrackerPlanningPanel,
	TrackerProjectDialogs,
	TrackerProjectHeader,
	TrackerProjectNotice,
	TrackerProjectToolbar,
	TrackerTimelinePanel,
	useProjectEpicFilter,
	useProjectEpics,
	useProjectPanel,
	useProjectSprintFilter,
	useProjectSprints,
	useProjectView,
	useTrackerProjectActions,
	useTrackerProjectData,
	useTrackerProjectIcon,
} from "../features/tracker";
import { useShowToast } from "../shared/ToastContext";
import { taskPath, useOpenTask } from "../shared/taskLink";
import { useWorkspace } from "../shared/WorkspaceContext";

export default function TrackerProjectPage() {
	const projectId = Number(useParams<{ projectId: string }>().projectId);
	const goTo = useOpenTask();
	const { activeWorkspaceId, user } = useWorkspace();
	const board = useBoard();
	const [boardTools, setBoardTools] = useState<HTMLDivElement | null>(null);
	const { subscribeTrackerEvents, subscribeCardEvents, connectionRevision } =
		board;
	const showToast = useShowToast();
	/** Where a new task starts; null while the dialog is closed. */
	const [createIn, setCreateIn] = useState<{
		phaseId: number | null;
		epicId?: number;
		sprint?: { id: number; name: string } | null;
	} | null>(null);
	const validId =
		Number.isInteger(projectId) && projectId > 0 ? projectId : null;

	const data = useTrackerProjectData({
		workspaceId: activeWorkspaceId,
		projectId: validId,
		showToast,
		subscribeTrackerEvents,
		subscribeCardEvents,
		connectionRevision,
	});
	const { project, projectItems, statuses, priorities, loadData } = data;
	const [view, setView] = useProjectView(project);

	const epics = useProjectEpics(activeWorkspaceId, project);
	const sprints = useProjectSprints(activeWorkspaceId, project);
	const sprintFilter = useProjectSprintFilter(project, sprints, {
		items: projectItems,
		itemsByPhase: data.itemsByPhase,
	});
	const epicFilter = useProjectEpicFilter(epics, sprintFilter);

	const { panel, showPanel } = useProjectPanel(
		projectId,
		project !== undefined && !data.loadError,
	);

	const actions = useTrackerProjectActions({
		workspaceId: activeWorkspaceId,
		project,
		showToast,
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

	/** From a filtered view, so that the new task shows in it. */
	const openCreateTask = (phaseId: number | null, epicId?: number) =>
		setCreateIn({ phaseId, epicId, sprint: sprintFilter.sprint });

	if (activeWorkspaceId === null) return null;

	if (data.loadError) {
		return (
			<TrackerProjectNotice
				kind="load-error"
				onAction={() => void loadData()}
			/>
		);
	}

	if (!data.loadSucceeded) {
		return (
			<p className="px-4 py-8 text-center text-neutral-500 text-sm md:px-6">
				Loading…
			</p>
		);
	}

	if (!project && data.archived) {
		return (
			<ArchivedProjectNotice
				workspaceId={activeWorkspaceId}
				project={data.archived}
				onDone={loadData}
			/>
		);
	}

	if (validId === null || (data.loadSucceeded && !project)) {
		return (
			<TrackerProjectNotice
				kind="not-found"
				onAction={() => goTo("/projects")}
			/>
		);
	}

	if (!project) return null;

	return (
		<ConvertProvider
			key={project.id}
			workspaceId={activeWorkspaceId}
			tasks={projectItems}
			onDone={() => {
				void loadData();
				void epics.reload();
			}}
		>
			<div
				className={`flex flex-col ${view === "board" ? "h-full" : "min-h-full"}`}
			>
				<TrackerProjectHeader
					workspaceId={activeWorkspaceId}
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
						className={
							view === "board"
								? "border-b border-neutral-200"
								: view === "timeline"
									? "grid grid-cols-1 items-center @min-[70rem]/project:grid-cols-[auto_minmax(0,1fr)]"
									: `grid grid-cols-1 items-center @min-[48rem]/project:grid-cols-[auto_minmax(0,1fr)] ${view === "planning" ? "grow grid-rows-[auto_auto_1fr] @min-[48rem]/project:grid-rows-[auto_1fr]" : ""}`
						}
					>
						<TrackerProjectToolbar
							view={view}
							boardTools={
								view === "board" ? (
									<div className="min-w-0 flex-auto" ref={setBoardTools} />
								) : null
							}
							onViewChange={setView}
							epics={epics}
							epicFilter={epicFilter}
							sprintFilter={sprintFilter}
							hasTasks={projectItems.length > 0}
						/>

						{view === "timeline" && (
							<TrackerTimelinePanel
								key={user.id}
								userId={user.id}
								workspaceId={activeWorkspaceId}
								project={project}
								itemsByPhase={epicFilter.itemsByPhase}
								allItemsByPhase={data.itemsByPhase}
								onOpenItem={(item) => goTo(taskPath(item.key))}
								onSchedule={data.scheduleItem}
								undoSchedule={data.undoSchedule}
								onReschedule={data.rescheduleItem}
								onReload={loadData}
								onAddTask={() => openCreateTask(null, epicFilter.newTaskEpicId)}
							/>
						)}
						{view === "planning" && (
							<ListEditorContext.Provider value={data.editors}>
								<TrackerPlanningPanel
									key={project.id}
									workspaceId={activeWorkspaceId}
									project={project}
									projects={data.projects}
									items={projectItems}
									itemsByPhase={data.itemsByPhase}
									statuses={statuses}
									epics={epics}
									projectSprints={sprints}
									onMoveTask={data.moveTask}
									onReload={loadData}
									onAddTask={(sprint, epicId) =>
										setCreateIn({ phaseId: null, epicId, sprint })
									}
								/>
							</ListEditorContext.Provider>
						)}
						{view === "reports" && (
							<ProjectReports data={data} sprints={sprints} />
						)}
						{view === "overview" && (
							<div className="col-span-full min-w-0">
								<ProjectOverview
									statuses={statuses}
									project={project}
									items={projectItems}
									epics={epics.epics}
									sprints={sprints.sprints}
									workspaceId={activeWorkspaceId}
									onSaved={data.updateProjectInState}
									onReload={loadData}
									onRefusal={data.showRefusal}
									showToast={showToast}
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
								canManage: project.canManage,
								toolbarTarget: boardTools,
								...projectBoardFilters(epics, epicFilter, sprintFilter),
								epic: epicFilter.filter,
								newTaskEpicId: epicFilter.newTaskEpicId,
								sprint: sprintFilter.filter,
								unplaced: epicFilter.items.filter(
									(i) => i.source === "tracker",
								),
							}}
						/>
					</div>
				)}

				<TrackerProjectDialogs
					workspaceId={activeWorkspaceId}
					project={project}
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
						defaultSprint={createIn.sprint ?? undefined}
						onClose={() => setCreateIn(null)}
						onCreated={() => void loadData()}
					/>
				)}
			</div>
		</ConvertProvider>
	);
}
