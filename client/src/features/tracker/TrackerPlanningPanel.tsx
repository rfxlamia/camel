import { Plus, Target } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { api } from "../../api";
import {
	buttonPrimaryClass,
	buttonSecondaryClass,
} from "../../shared/atomClasses";
import EmptyState from "../../shared/EmptyState";
import { useShowToast } from "../../shared/ToastContext";
import { EpicFilter } from "./EpicFilter";
import { EstimatesAsked } from "./EstimatesAsked";
import { versionedSaveError } from "./projectSaveError";
import { TrackerEndedSprints } from "./TrackerEndedSprints";
import { type EpicPanel, TrackerEpicPanels } from "./TrackerEpicPanels";
import { TrackerEpicSection } from "./TrackerEpicSection";
import { TrackerSprintsPanel } from "./TrackerSprintsPanel";
import type {
	EpicState,
	TrackerEpic,
	TrackerProject,
	TrackerSprint,
	TrackerVocabulary,
	WorkItem,
} from "./trackerTypes";
import { usePlanningFilter } from "./usePlanningFilter";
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

/** The project's sprints, if it uses them, its Epics, and its ended sprints. Render it under a `key` of the project id. */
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
	const showToast = useShowToast();
	const { epics, loaded, failed, reload, change } = projectEpics;
	const filter = usePlanningFilter(project.id, projectEpics);
	const [openIds, setOpenIds] = useState<ReadonlySet<number>>(new Set());
	const [panel, setPanel] = useState<EpicPanel | null>(null);
	const filterRef = useRef<HTMLButtonElement>(null);
	/** What opened the panel; Safari does not focus a clicked button. */
	const openerRef = useRef<HTMLElement>(null);
	const headingId = useId();
	const sprintsEnabled = project.sprintsEnabled ?? false;
	const open = (next: EpicPanel, opener: HTMLElement | null) => {
		openerRef.current = opener;
		if (next.kind === "epic") filter.remember(next.id);
		setPanel(next);
	};

	// The Epic can take what opened its drawer with it, also after the drawer
	// closed; give the focus a place again.
	// biome-ignore lint/correctness/useExhaustiveDependencies: the button leaves with its Epic.
	useEffect(() => {
		if (panel !== null || openerRef.current?.isConnected !== false) return;
		openerRef.current = null;
		if (document.activeElement === document.body) filterRef.current?.focus();
	}, [panel, epics]);

	const itemsByEpic = useMemo(() => {
		const groups = new Map<number, WorkItem[]>();
		for (const phaseId of [...project.phases.map((p) => p.id), null]) {
			for (const item of itemsByPhase.get(phaseId) ?? []) {
				if (item.epicId == null) continue;
				groups.set(item.epicId, [...(groups.get(item.epicId) ?? []), item]);
			}
		}
		return groups;
	}, [itemsByPhase, project.phases]);

	const toggle = (id: number) =>
		setOpenIds((prev) => {
			const next = new Set(prev);
			if (!next.delete(id)) next.add(id);
			return next;
		});

	const changeState = async (epic: TrackerEpic, state: EpicState) => {
		try {
			await change(() =>
				api.updateTrackerEpic(workspaceId, epic.id, {
					version: epic.version,
					state,
				}),
			);
		} catch (err) {
			showToast(
				versionedSaveError(
					err,
					"Couldn't change the state.",
					"Someone else changed this Epic first. This is the latest version.",
				),
				"error",
			);
		}
	};

	const newEpicButton = (
		<button
			type="button"
			onClick={({ currentTarget }) => open({ kind: "create" }, currentTarget)}
			className={`${epics.length === 0 && !sprintsEnabled ? buttonPrimaryClass : buttonSecondaryClass} any-pointer-coarse:min-h-11`}
		>
			<Plus size={15} aria-hidden />
			New epic
		</button>
	);

	const content = (
		<>
			{failed && (
				<div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
					<p className="text-error-700">Couldn't load this project's Epics.</p>
					<button
						type="button"
						onClick={() => void reload()}
						className={buttonSecondaryClass}
					>
						Try again
					</button>
				</div>
			)}
			{!loaded && !failed && (
				<p className="py-8 text-center text-muted text-sm">Loading…</p>
			)}
			{loaded && epics.length === 0 && sprintsEnabled && (
				<p className="text-muted text-sm">
					No Epics yet. An Epic gathers the tasks behind one outcome.
				</p>
			)}
			{loaded && epics.length === 0 && !sprintsEnabled && (
				<EmptyState
					icon={Target}
					title="Clean slate"
					description="An Epic gathers the tasks behind one outcome, whatever phase they are in."
					action={newEpicButton}
					className="my-auto py-16"
				/>
			)}
			{loaded && epics.length > 0 && (
				<>
					{!sprintsEnabled && <div>{newEpicButton}</div>}
					{epics.map((epic) => (
						<TrackerEpicSection
							key={epic.id}
							epic={epic}
							items={itemsByEpic.get(epic.id) ?? []}
							phases={project.phases}
							statuses={statuses}
							showEstimates={project.timeEstimatesEnabled ?? false}
							open={openIds.has(epic.id)}
							onToggle={() => toggle(epic.id)}
							onAddTask={() => onAddTask(null, epic.id)}
							onOpenDetails={(opener) =>
								open({ kind: "epic", id: epic.id }, opener)
							}
							onStateChange={(state) => changeState(epic, state)}
						/>
					))}
				</>
			)}
		</>
	);

	return (
		<>
			{/* Beside the view switch, or under it on a narrow page. */}
			<div className="flex min-w-0 px-4 pb-3 @min-[48rem]/project:justify-end @min-[48rem]/project:py-3 md:px-6">
				<EpicFilter
					epics={projectEpics}
					filter={filter}
					triggerRef={filterRef}
					onOpen={(id) => open({ kind: "epic", id }, filterRef.current)}
					onCreate={() => open({ kind: "create" }, filterRef.current)}
					onManage={() => open({ kind: "manage" }, filterRef.current)}
				/>
			</div>
			<div className="col-span-full flex min-w-0 flex-col gap-3 self-stretch px-4 pb-6 md:px-6">
				<EstimatesAsked
					workspaceId={workspaceId}
					project={project}
					items={items}
					onReload={onReload}
				/>
				<TrackerSprintsPanel
					workspaceId={workspaceId}
					project={project}
					projectSprints={projectSprints}
					items={items}
					statuses={statuses}
					epics={projectEpics}
					filter={filter}
					onMoveTask={onMoveTask}
					onReload={onReload}
					onAddTask={(sprint) => onAddTask(sprint, filter.newTaskEpicId)}
				/>
				{sprintsEnabled ? (
					<section
						aria-labelledby={headingId}
						className="mt-5 flex flex-col gap-3"
					>
						<div className="flex flex-wrap items-center justify-between gap-3">
							<h2 id={headingId} className="font-bold text-content text-md">
								Epics
							</h2>
							{loaded && newEpicButton}
						</div>
						{content}
					</section>
				) : (
					content
				)}
				<TrackerEndedSprints
					workspaceId={workspaceId}
					sprints={projectSprints.sprints}
					estimatesOn={project.timeEstimatesEnabled ?? false}
				/>
				<TrackerEpicPanels
					workspaceId={workspaceId}
					project={project}
					projects={projects}
					itemsByPhase={itemsByPhase}
					statuses={statuses}
					epics={projectEpics}
					filter={filter}
					panel={panel}
					onPanel={setPanel}
					onCreated={(id) => setOpenIds((prev) => new Set(prev).add(id))}
					onAddTask={(epicId) => onAddTask(null, epicId)}
					onReload={onReload}
					returnFocusRef={openerRef}
				/>
			</div>
		</>
	);
}
