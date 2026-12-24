import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { BoardPageSurface, useBoard } from "../features/board";
import {
	readCollapsedPhases,
	TrackerCreateModal,
	TrackerPlanningPanel,
	TrackerProjectDialogs,
	TrackerProjectHeader,
	TrackerProjectNotice,
	TrackerProjectPhaseList,
	TrackerTimelinePanel,
	useProjectEpics,
	useProjectPanel,
	useProjectView,
	useTrackerProjectActions,
	useTrackerProjectData,
	useTrackerProjectIcon,
	writeCollapsedPhases,
} from "../features/tracker";
import { SegmentedControl } from "../shared/SegmentedControl";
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
		updateProjectInState: data.updateProjectInState,
		updatePhaseInState: data.updatePhaseInState,
		appendPhaseInState: data.appendPhaseInState,
	});

	const iconActions = useTrackerProjectIcon({
		workspaceId: activeWorkspaceId,
		project,
		showToast,
		loadData,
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

	const openCreateTask = (phaseId: number | null) => setCreateIn({ phaseId });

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

			{/* On the Board view the Board below takes the free height. */}
			<div
				className={`@container/project flex flex-col ${view === "board" ? "" : "grow"}`}
			>
				<div
					className={`grid grid-cols-1 items-center @min-[48rem]/project:grid-cols-[auto_minmax(0,1fr)] ${view === "list" || view === "planning" ? "grow grid-rows-[auto_1fr]" : ""}`}
				>
					<div className="px-4 py-3 md:px-6 any-pointer-coarse:[&_button]:min-h-11 any-pointer-coarse:[&_button]:min-w-11">
						<div data-tour="views" className="w-fit">
							<SegmentedControl
								label="View"
								options={[
									{ value: "board", label: "Board" },
									{ value: "list", label: "List" },
									{ value: "timeline", label: "Timeline" },
									{ value: "planning", label: "Planning" },
								]}
								value={view}
								onChange={setView}
							/>
						</div>
					</div>

					{view === "timeline" && (
						<TrackerTimelinePanel
							workspaceId={activeWorkspaceId}
							project={project}
							itemsByPhase={data.itemsByPhase}
							onOpenItem={(item) => navigate(`/tracker/${item.key}`)}
							onReschedule={data.rescheduleItem}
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
							onAddTask={(epicId) => setCreateIn({ phaseId: null, epicId })}
						/>
					)}
					{view === "list" && (
						<div className="col-span-full flex min-w-0 flex-col self-stretch">
							<TrackerProjectPhaseList
								project={project}
								projectItemCount={projectItems.length}
								itemsByPhase={data.itemsByPhase}
								editors={data.editors}
								collapsedKeys={collapsedKeys}
								onTogglePhase={togglePhase}
								onReorder={(phaseId, oldIndex, newIndex, itemKey) =>
									void data.reorderPhaseItems(
										phaseId,
										oldIndex,
										newIndex,
										itemKey,
									)
								}
								onAddTask={openCreateTask}
								actions={actions}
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
							unplaced: projectItems.filter((i) => i.source === "tracker"),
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
					onClose={() => setCreateIn(null)}
					onCreated={() => void loadData()}
				/>
			)}
		</div>
	);
}
