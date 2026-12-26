import { Plus, Target } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { api } from "../../api";
import {
	buttonPrimaryClass,
	buttonSecondaryClass,
} from "../../shared/atomClasses";
import EmptyState from "../../shared/EmptyState";
import { useShowToast } from "../../shared/ToastContext";
import { EpicDrawer } from "./EpicDrawer";
import { EstimatesAsked } from "./EstimatesAsked";
import { versionedSaveError } from "./projectSaveError";
import { TrackerEndedSprints } from "./TrackerEndedSprints";
import { type EpicDraft, TrackerEpicDialog } from "./TrackerEpicDialog";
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
import type { EpicChanges } from "./useEpicDraft";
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
	onAddTask: (epicId: number) => void;
	onAddSprintTask: (sprint: TrackerSprint | null) => void;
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
	epics: { epics, loaded, failed, reload, change, remove },
	projectSprints,
	onAddTask,
	onAddSprintTask,
	onMoveTask,
	onReload,
}: Props) {
	const showToast = useShowToast();
	const [openIds, setOpenIds] = useState<ReadonlySet<number>>(new Set());
	const [dialog, setDialog] = useState<"create" | number | null>(null);
	const newEpicRef = useRef<HTMLButtonElement>(null);
	/** What opened the drawer; Safari does not focus a clicked button. */
	const openerRef = useRef<HTMLElement>(null);
	const headingId = useId();
	const sprintsEnabled = project.sprintsEnabled ?? false;
	const shown = epics.find((epic) => epic.id === dialog);
	const gone = loaded && typeof dialog === "number" && !shown;

	useEffect(() => {
		if (!gone) return;
		setDialog(null);
		showToast("That epic is no longer in this project.");
	}, [gone, showToast]);

	// The Epic can take what opened its drawer with it, also after the drawer
	// closed; give the focus a place again.
	// biome-ignore lint/correctness/useExhaustiveDependencies: the button leaves with its Epic.
	useEffect(() => {
		if (dialog !== null || openerRef.current?.isConnected !== false) return;
		openerRef.current = null;
		if (document.activeElement === document.body) newEpicRef.current?.focus();
	}, [dialog, epics]);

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

	const create = async ({ title, description }: EpicDraft) => {
		const created = await change(() =>
			api.createTrackerEpic(workspaceId, project.id, {
				title,
				...(description && { description }),
			}),
		);
		setOpenIds((prev) => new Set(prev).add(created.id));
	};

	const update = (id: number, changes: EpicChanges, version: number) =>
		change(() =>
			api.updateTrackerEpic(workspaceId, id, { version, ...changes }),
		);

	const changeState = async (epic: TrackerEpic, state: EpicState) => {
		try {
			await update(epic.id, { state }, epic.version);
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

	const moveEpic = async (epic: TrackerEpic, target: TrackerProject) => {
		// The dialog can end in another project than the one picked (#472).
		let ended = target.id;
		try {
			await remove(epic.id, async () => {
				const moved = await api.updateTrackerEpic(workspaceId, epic.id, {
					version: epic.version,
					projectId: target.id,
				});
				ended = moved.projectId;
			});
		} catch (err) {
			showToast(
				versionedSaveError(
					err,
					"Couldn't move the Epic.",
					"Someone else changed this Epic first. This is the latest version.",
				),
				"error",
			);
			return;
		}
		const name = projects.find((project) => project.id === ended)?.name;
		showToast(`${epic.key} moved to ${name ?? target.name}`, "success");
		await onReload();
	};

	const newEpicButton = (
		<button
			ref={newEpicRef}
			type="button"
			onClick={() => setDialog("create")}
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
							onAddTask={() => onAddTask(epic.id)}
							onOpenDetails={(opener) => {
								openerRef.current = opener;
								setDialog(epic.id);
							}}
							onStateChange={(state) => changeState(epic, state)}
						/>
					))}
				</>
			)}
		</>
	);

	return (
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
				onMoveTask={onMoveTask}
				onReload={onReload}
				onAddTask={onAddSprintTask}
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
			{dialog === "create" && (
				<TrackerEpicDialog
					onSave={create}
					onClose={() => setDialog(null)}
					returnFocusRef={newEpicRef}
				/>
			)}
			{shown && (
				<EpicDrawer
					key={shown.id}
					epic={shown}
					items={itemsByEpic.get(shown.id) ?? []}
					statuses={statuses}
					projects={projects}
					showEstimates={project.timeEstimatesEnabled ?? false}
					onAddTask={() => onAddTask(shown.id)}
					onMove={(epic, target) => void moveEpic(epic, target)}
					save={(changes, version) => update(shown.id, changes, version)}
					onClose={() => setDialog(null)}
					returnFocusRef={openerRef}
				/>
			)}
		</div>
	);
}
