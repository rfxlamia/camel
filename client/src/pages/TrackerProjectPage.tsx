import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { BoardPageSurface, useBoard } from "../features/board";
import {
	readCollapsedPhases,
	TrackerConfirmDialog,
	TrackerCreateModal,
	TrackerProjectHeader,
	TrackerProjectIconDialog,
	TrackerProjectNotice,
	TrackerProjectPhaseList,
	TrackerProjectSettingsDialog,
	TrackerTimelinePanel,
	useTrackerProjectActions,
	useTrackerProjectData,
	useTrackerProjectIcon,
	writeCollapsedPhases,
} from "../features/tracker";
import { SegmentedControl } from "../shared/SegmentedControl";
import { useShowToast } from "../shared/ToastContext";
import { useWorkspace } from "../shared/WorkspaceContext";

type ProjectView = "board" | "list" | "timeline";

function projectView(param: string | null): ProjectView {
	return param === "board" || param === "timeline" ? param : "list";
}

function releasedTaskMessage(count: number): string {
	const noun = count === 1 ? "task" : "tasks";
	return `${count} ${noun} will be released to the unassigned list`;
}

export default function TrackerProjectPage() {
	const { projectId: projectIdParam } = useParams<{ projectId: string }>();
	const navigate = useNavigate();
	const { activeWorkspaceId } = useWorkspace();
	const [searchParams, setSearchParams] = useSearchParams();
	const view = projectView(searchParams.get("view"));
	const setView = (next: ProjectView) =>
		setSearchParams(
			(prev) => {
				const params = new URLSearchParams(prev);
				if (next === "list") params.delete("view");
				else params.set("view", next);
				return params;
			},
			{ replace: true },
		);
	const board = useBoard();
	const { subscribeTrackerEvents, subscribeCardEvents } = board;
	const showToast = useShowToast();
	const [collapsedKeys, setCollapsedKeys] = useState<Set<string>>(new Set());
	const [createOpen, setCreateOpen] = useState(false);
	const [createPhaseId, setCreatePhaseId] = useState<number | null>(null);
	const [settingsProjectId, setSettingsProjectId] = useState<number | null>(
		null,
	);
	const collapsedKeysRef = useRef(collapsedKeys);
	collapsedKeysRef.current = collapsedKeys;

	const projectId = Number(projectIdParam);
	const projectIdValid = Number.isInteger(projectId) && projectId > 0;

	useEffect(() => {
		setSettingsProjectId(null);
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

	useEffect(() => {
		if (data.loadError) setSettingsProjectId(null);
	}, [data.loadError]);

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

	const openCreateTask = (phaseId: number | null) => {
		setCreatePhaseId(phaseId);
		setCreateOpen(true);
	};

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

	const { deletingPhaseId } = actions;
	const deletingPhase = deletingPhaseId
		? project.phases.find((phase) => phase.id === deletingPhaseId)
		: undefined;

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
				onOpenSettings={() => setSettingsProjectId(project.id)}
			/>

			{/* On the Board view the Board below takes the free height. */}
			<div
				className={`@container/project flex flex-col ${view === "board" ? "" : "grow"}`}
			>
				<div
					className={`grid grid-cols-1 items-center @min-[48rem]/project:grid-cols-[auto_minmax(0,1fr)] ${view === "list" ? "grow grid-rows-[auto_1fr]" : ""}`}
				>
					<div className="px-4 py-3 md:px-6 any-pointer-coarse:[&_button]:min-h-11 any-pointer-coarse:[&_button]:min-w-11">
						<SegmentedControl
							label="View"
							options={[
								{ value: "board", label: "Board" },
								{ value: "list", label: "List" },
								{ value: "timeline", label: "Timeline" },
							]}
							value={view}
							onChange={setView}
						/>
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

			{actions.projectDeleteOpen && (
				<TrackerConfirmDialog
					ariaLabel="Confirm delete project"
					title="Delete this project?"
					description={releasedTaskMessage(projectItems.length)}
					onCancel={() => actions.setProjectDeleteOpen(false)}
					onConfirm={actions.confirmDeleteProject}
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

			{settingsProjectId === project.id && (
				<TrackerProjectSettingsDialog
					workspaceId={activeWorkspaceId}
					project={project}
					members={data.editors.catalogs.members}
					membersLoadState={data.editors.catalogs.membersLoadState}
					onUpdated={data.updateProjectInState}
					onReload={loadData}
					onClose={() => setSettingsProjectId(null)}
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

			{createOpen && (
				<TrackerCreateModal
					workspaceId={activeWorkspaceId}
					statuses={statuses}
					priorities={priorities}
					defaultProjectId={project.id}
					defaultPhaseId={createPhaseId}
					onClose={() => setCreateOpen(false)}
					onCreated={() => void loadData()}
				/>
			)}
		</div>
	);
}
