import { Plus } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api } from "../../api";
import {
	buttonPrimaryClass,
	buttonSecondaryClass,
} from "../../shared/atomClasses";
import { useShowToast } from "../../shared/ToastContext";
import { EstimateAskDialog } from "./EstimateAskDialog";
import { focusPage } from "./focusPage";
import { failureStatus, isVersionConflict } from "./projectSaveError";
import { SprintStartDialog } from "./SprintStartDialog";
import { planningItems } from "./sprintPlanning";
import { TrackerPlanningGroups } from "./TrackerPlanningGroups";
import { TrackerRunningSprintFigures } from "./TrackerRunningSprintFigures";
import { TrackerSprintDeleteDialog } from "./TrackerSprintDeleteDialog";
import { TrackerSprintDialog } from "./TrackerSprintDialog";
import { TrackerSprintEndDialog } from "./TrackerSprintEndDialog";
import { TrackerSprintSection } from "./TrackerSprintSection";
import type { SprintChanges, SprintEnding } from "./trackerSprintApi";
import type {
	TrackerEpic,
	TrackerProject,
	TrackerSprint,
	TrackerVocabulary,
	WorkItem,
} from "./trackerTypes";
import type { PlanningFilter } from "./usePlanningFilter";
import type { useProjectSprints } from "./useProjectSprints";
import { SPRINT_GONE, useStartSprint } from "./useStartSprint";
import type { MoveTask } from "./useTaskPlanning";

interface Props {
	toolbar?: HTMLDivElement | null;
	workspaceId: number;
	project: TrackerProject;
	/** The project's sprints; only ended ones while planning is off. */
	projectSprints: ReturnType<typeof useProjectSprints>;
	/** All Tasks of the project. */
	items: WorkItem[];
	statuses: TrackerVocabulary[];
	epics: ReadonlyMap<number, TrackerEpic>;
	filter: PlanningFilter;
	onMoveTask: MoveTask;
	/** Loads the project and its Tasks again. */
	onReload: () => Promise<unknown>;
	onAddTask: (sprint: TrackerSprint | null) => void;
}

/** The project's open sprints and their Tasks; nothing while planning is off. */
export function TrackerSprintsPanel({
	toolbar,
	workspaceId,
	project,
	projectSprints: { sprints, loaded, failed, reload, change, remove },
	items,
	statuses,
	epics,
	filter,
	onMoveTask,
	onReload,
	onAddTask,
}: Props) {
	const showToast = useShowToast();
	const headingId = useId();
	const [creating, setCreating] = useState(false);
	const [editingId, setEditingId] = useState<number | null>(null);
	const [endingId, setEndingId] = useState<number | null>(null);
	/** As it was then: when it is gone or has ended, the server says so. */
	const [asking, setAsking] = useState<TrackerSprint | null>(null);
	const starter = useStartSprint(
		workspaceId,
		change,
		onReload,
		project.timeEstimatesEnabled ?? false,
	);
	const { release } = starter;
	const [deleting, setDeleting] = useState<TrackerSprint | null>(null);
	/** Why the server refused the last save, in case the sprint is gone now. */
	const refusalRef = useRef<string | null>(null);
	const newSprintRef = useRef<HTMLButtonElement>(null);

	const enabled = project.sprintsEnabled ?? false;
	const canManage = project.canManage ?? false;
	// Those on screen may be from before planning was turned off.
	const open = enabled
		? sprints
				.filter((sprint) => sprint.state !== "ended")
				.sort(
					(a, b) =>
						Number(b.state === "running") - Number(a.state === "running"),
				)
		: [];
	const running = open.some((sprint) => sprint.state === "running");
	/** Also once it has ended: its dialog tells. */
	const ending = sprints.find((sprint) => sprint.id === endingId);
	const editing = open.find((sprint) => sprint.id === editingId);
	const lostForm =
		(editingId !== null && !editing && (loaded || !enabled)) ||
		(creating && !enabled);

	// Someone deleted or ended the sprint, or turned planning off, under the form.
	useEffect(() => {
		if (!lostForm) return;
		showToast(
			refusalRef.current ??
				(enabled ? SPRINT_GONE : "Sprint planning is off for this project."),
			"error",
		);
		setEditingId(null);
		setCreating(false);
		if (newSprintRef.current) newSprintRef.current.focus();
		else focusPage();
	}, [lostForm, enabled, showToast]);

	const closeEnding = useCallback(() => setEndingId(null), []);

	// The button that opened the dialog may be gone by then.
	useEffect(() => {
		if (!asking) return;
		return () => {
			if (document.activeElement !== document.body) return;
			if (newSprintRef.current) newSprintRef.current.focus();
			else focusPage();
		};
	}, [asking]);

	useEffect(() => {
		if (enabled) return;
		setAsking(null);
		setDeleting(null);
		setEndingId(null);
		release();
	}, [enabled, release]);

	if (!enabled) return null;

	const saveEdit = async (
		sprint: TrackerSprint,
		changes: SprintChanges,
		version: number,
	) => {
		refusalRef.current = null;
		try {
			await change(() =>
				api.updateTrackerSprint(workspaceId, sprint.id, {
					...changes,
					version,
				}),
			);
		} catch (err) {
			if (failureStatus(err) === 409 && !isVersionConflict(err)) {
				refusalRef.current = (err as Error).message;
			}
			throw err;
		}
	};

	const end = async (sprint: TrackerSprint, ending: SprintEnding) => {
		await change(
			async () =>
				(await api.endTrackerSprint(workspaceId, sprint.id, ending)).sprint,
		);
		void onReload();
	};

	const createButton = canManage && (
		<button
			ref={newSprintRef}
			type="button"
			onClick={() => {
				refusalRef.current = null;
				setCreating(true);
			}}
			className={`${loaded && open.length === 0 ? buttonPrimaryClass : buttonSecondaryClass} any-pointer-coarse:min-h-11`}
		>
			<Plus size={15} aria-hidden />
			New sprint
		</button>
	);
	return (
		<section aria-labelledby={headingId} className="flex flex-col gap-2">
			<h2 id={headingId} className="sr-only">
				Sprints
			</h2>
			{toolbar ? createPortal(createButton, toolbar) : createButton}
			{failed && (
				<div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
					<p className="text-error-700">
						Couldn't load this project's sprints.
					</p>
					<button
						type="button"
						aria-label="Try again to load the sprints"
						onClick={() => void reload()}
						className={`${buttonSecondaryClass} any-pointer-coarse:min-h-11`}
					>
						Try again
					</button>
				</div>
			)}
			{!loaded && !failed && <p className="text-muted text-sm">Loading…</p>}
			{loaded && open.length === 0 && (
				<p className="text-muted text-sm">
					{sprints.length ? "No active sprint." : "No sprints yet."}{" "}
					{canManage
						? "Create one to plan the next stretch of work."
						: "A project manager can create one."}
				</p>
			)}
			{loaded && (
				<TrackerPlanningGroups
					project={project}
					sprints={open}
					items={items}
					statuses={statuses}
					epics={epics}
					filter={filter}
					onMoveTask={onMoveTask}
					onAddTask={onAddTask}
					renderSprint={(sprint, tasks, heading, rows) => (
						<TrackerSprintSection
							sprint={sprint}
							canManage={canManage}
							items={tasks}
							showEstimates={project.timeEstimatesEnabled ?? false}
							heading={heading}
							first={sprint === open[0]}
							onStart={
								sprint.state === "planned" && !running
									? (button) => void starter.start(sprint, button)
									: undefined
							}
							starting={starter.starting}
							onAsk={() => setAsking(sprint)}
							onEnd={() => setEndingId(sprint.id)}
							onEdit={() => {
								refusalRef.current = null;
								setEditingId(sprint.id);
							}}
							onDelete={() => setDeleting(sprint)}
							report={
								sprint.state === "running" && (
									<TrackerRunningSprintFigures
										workspaceId={workspaceId}
										sprint={sprint}
										signals={[sprint.version, project, items]}
									/>
								)
							}
						>
							{rows}
						</TrackerSprintSection>
					)}
				/>
			)}
			{creating && (
				<TrackerSprintDialog
					onSave={(changes) =>
						change(() =>
							api.createTrackerSprint(workspaceId, project.id, changes),
						)
					}
					onClose={() => setCreating(false)}
				/>
			)}
			{editing && (
				<TrackerSprintDialog
					key={editing.id}
					sprint={editing}
					onSave={(changes, version) => saveEdit(editing, changes, version)}
					onClose={() => setEditingId(null)}
				/>
			)}
			{starter.dialog && <SprintStartDialog {...starter.dialog} />}
			{asking && (
				<EstimateAskDialog
					workspaceId={workspaceId}
					scope={{ sprintId: asking.id }}
					onClose={() => setAsking(null)}
				/>
			)}
			{ending && (
				<TrackerSprintEndDialog
					key={ending.id}
					sprint={ending}
					items={planningItems(items, project.id, ending.id)}
					planned={open.filter((sprint) => sprint.state === "planned")}
					onEnd={(choices) => end(ending, choices)}
					onClose={closeEnding}
					focusAfterRef={newSprintRef}
				/>
			)}
			{deleting && (
				<TrackerSprintDeleteDialog
					workspaceId={workspaceId}
					sprint={deleting}
					remove={remove}
					onClose={() => setDeleting(null)}
					focusAfterRef={newSprintRef}
				/>
			)}
		</section>
	);
}
