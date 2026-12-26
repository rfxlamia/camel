import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { BoardPageSurface, useBoard } from "../features/board";
import {
	ConvertProvider,
	ProjectOverview,
	ProjectReports,
	readCollapsedPhases,
	TrackerCreateModal,
	TrackerNoManagerHint,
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
	useProjectSprintFilter,
	useProjectSprints,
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
	const board = useBoard();
	const { subscribeTrackerEvents, subscribeCardEvents, connectionRevision } =
		board;
	const showToast = useShowToast();
	const [collapsedKeys, setCollapsedKeys] = useState<Set<string>>(new Set());
	/** Where a new task starts; null while the dialog is closed. */
	const [createIn, setCreateIn] = useState<{
		phaseId: number | null;
		epicId?: number;
		sprint?: { id: number; name: string };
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

	/** From a filtered view, so that the new task shows in it. */
	const openCreateTask = (phaseId: number | null, epicId?: number) =>
		setCreateIn({ phaseId, epicId, sprint: sprintFilter.sprint });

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
							sprintFilter={sprintFilter}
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
								onReload={loadData}
								onAddTask={() => openCreateTask(null, epicFilter.epic?.id)}
							/>
						)}
						{view === "planning" && (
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
								onAddSprintTask={(sprint) =>
									setCreateIn({ phaseId: null, sprint: sprint ?? undefined })
								}
								onMoveTask={data.moveTask}
								onReload={loadData}
								onAddTask={(epicId) => setCreateIn({ phaseId: null, epicId })}
							/>
						)}
						{view === "reports" && (
							<ProjectReports key={project.id} items={projectItems} />
						)}
						{view === "overview" && (
							<div className="col-span-full min-w-0">
								<ProjectOverview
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
						{view === "list" && (
							<div className="col-span-full flex min-w-0 flex-col self-stretch">
								<TrackerProjectList
									project={project}
									data={data}
									epics={epics}
									epicFilter={epicFilter}
									sprintFilter={sprintFilter}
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
								canManage: project.canManage,
								epic: epicFilter.filter,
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
						defaultSprint={createIn.sprint}
						onClose={() => setCreateIn(null)}
						onCreated={() => void loadData()}
					/>
				)}
			</div>
		</ConvertProvider>
	);
}
