import { useMemo, useRef, useState } from "react";
import { EpicFilter } from "./EpicFilter";
import { EstimatesAsked } from "./EstimatesAsked";
import { PlanningEpicPanel } from "./PlanningEpicPanel";
import { PlanningFields } from "./PlanningFields";
import { PlanningFilterButton } from "./PlanningFilterButton";
import { TrackerEndedSprints } from "./TrackerEndedSprints";
import { type EpicPanel, TrackerEpicPanels } from "./TrackerEpicPanels";
import { TrackerOpenTasks } from "./TrackerOpenTasks";
import { TrackerSprintsPanel } from "./TrackerSprintsPanel";
import type {
	TrackerProject,
	TrackerSprint,
	TrackerVocabulary,
	WorkItem,
} from "./trackerTypes";
import { usePlanningFilter } from "./usePlanningFilter";
import { usePlanningFocus } from "./usePlanningFocus";
import { usePlanningPeople } from "./usePlanningPeople";
import type { ProjectEpics } from "./useProjectEpics";
import type { useProjectSprints } from "./useProjectSprints";
import type { MoveTask } from "./useTaskPlanning";

interface Props {
	workspaceId: number;
	project: TrackerProject;
	/** The workspace's projects, for moving an Epic. */
	projects: TrackerProject[];
	/** All Tasks of the project, and the same by phase in list order. */
	items: WorkItem[];
	itemsByPhase: Map<number | null, WorkItem[]>;
	statuses: TrackerVocabulary[];
	epics: ProjectEpics;
	projectSprints: ReturnType<typeof useProjectSprints>;
	/** Starts a new Task in the sprint, or in none, and in the Epic. */
	onAddTask: (sprint: TrackerSprint | null, epicId?: number) => void;
	onMoveTask: MoveTask;
	/** Loads the project and its Tasks again. */
	onReload: () => Promise<unknown>;
}

/** The project's sprints, or its open Tasks if it uses none, and its ended sprints. Render it under a `key` of the project id. */
export function TrackerPlanningPanel({
	workspaceId,
	project,
	projects,
	items,
	itemsByPhase,
	statuses,
	epics: projectEpics,
	projectSprints,
	onAddTask,
	onMoveTask,
	onReload,
}: Props) {
	const [toolbar, setToolbar] = useState<HTMLDivElement | null>(null);
	const people = usePlanningPeople(items);
	const filter = usePlanningFilter(project.id, projectEpics, {
		statuses,
		people,
	});
	const [panel, setPanel] = useState<EpicPanel | null>(null);
	const createRef = useRef<HTMLButtonElement>(null);
	/** What opened the dialog, to give the focus back to it. */
	const [fromPanel, setFromPanel] = useState<"create" | "row" | null>(null);
	const rowRef = useRef<HTMLButtonElement | null>(null);
	const filterRef = useRef<HTMLButtonElement>(null);
	const groupsRef = usePlanningFocus(project.sprintsEnabled ?? false);
	const epicsById = useMemo(
		() => new Map(projectEpics.epics.map((epic) => [epic.id, epic])),
		[projectEpics.epics],
	);
	const endedCount = projectSprints.sprints.filter(
		(s) => s.state === "ended",
	).length;
	const addTask = (sprint: TrackerSprint | null) =>
		onAddTask(sprint, filter.newTaskEpicId);

	return (
		<>
			{/* Beside the view switch, or under it on a narrow page. */}
			<div className="flex min-w-0 flex-wrap items-center gap-2 px-4 pb-3 @min-[48rem]/project:justify-end @min-[48rem]/project:py-3 md:px-6">
				<EpicFilter
					epics={projectEpics}
					filter={filter}
					triggerRef={filterRef}
					onOpen={(id) => {
						filter.remember(id);
						setPanel({ kind: "epic", id });
					}}
					onCreate={() => setPanel({ kind: "create" })}
					onManage={() => setPanel({ kind: "manage" })}
				/>
				<PlanningFilterButton
					filter={filter}
					statuses={statuses}
					people={people.people}
				/>
				<div ref={setToolbar} className="empty:hidden" />
			</div>
			<div className="col-span-full flex min-w-0 gap-4 self-stretch px-4 pb-6 md:px-6">
				<PlanningEpicPanel
					epics={projectEpics}
					items={items}
					filter={filter}
					createRef={createRef}
					onCreate={() => {
						setFromPanel("create");
						setPanel({ kind: "create" });
					}}
					onOpen={(id, button) => {
						rowRef.current = button;
						setFromPanel("row");
						filter.remember(id);
						setPanel({ kind: "epic", id });
					}}
				/>
				<div ref={groupsRef} className="flex min-w-0 flex-1 flex-col gap-3">
					<EstimatesAsked
						workspaceId={workspaceId}
						project={project}
						items={items}
						onReload={onReload}
					/>
					{/* Also while planning is off: it tells whoever has a sprint open. */}
					<PlanningFields.Provider
						value={{ workspaceId, members: people.members, onReload }}
					>
						<TrackerSprintsPanel
							toolbar={toolbar}
							workspaceId={workspaceId}
							project={project}
							projectSprints={projectSprints}
							items={items}
							statuses={statuses}
							epics={epicsById}
							filter={filter}
							onMoveTask={onMoveTask}
							onReload={onReload}
							onAddTask={addTask}
						/>
						{!project.sprintsEnabled && (
							<TrackerOpenTasks
								project={project}
								itemsByPhase={itemsByPhase}
								statuses={statuses}
								epics={epicsById}
								filter={filter}
								onAddTask={() => addTask(null)}
							/>
						)}
					</PlanningFields.Provider>
					{endedCount > 0 && (
						<details className="border-line border-t pt-3">
							<summary className="cursor-pointer rounded-sm py-2 font-semibold text-muted text-sm hover:text-content focus-visible:outline-focus">
								Sprint history ({endedCount})
							</summary>
							<TrackerEndedSprints
								workspaceId={workspaceId}
								sprints={projectSprints.sprints}
								estimatesOn={project.timeEstimatesEnabled ?? false}
							/>
						</details>
					)}
					<TrackerEpicPanels
						workspaceId={workspaceId}
						project={project}
						projects={projects}
						itemsByPhase={itemsByPhase}
						statuses={statuses}
						epics={projectEpics}
						filter={filter}
						panel={panel}
						onPanel={(next) => {
							if (!next) setFromPanel(null);
							setPanel(next);
						}}
						onAddTask={(epicId) => onAddTask(null, epicId)}
						onReload={onReload}
						returnFocusRef={
							fromPanel === "create"
								? createRef
								: fromPanel === "row" && rowRef.current?.isConnected
									? rowRef
									: filterRef
						}
					/>
				</div>
			</div>
		</>
	);
}
