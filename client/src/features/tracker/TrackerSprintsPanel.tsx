import { Plus } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { api } from "../../api";
import {
	buttonPrimaryClass,
	buttonSecondaryClass,
} from "../../shared/atomClasses";
import { useShowToast } from "../../shared/ToastContext";
import { focusPage } from "./focusPage";
import {
	failureStatus,
	isVersionConflict,
	versionedSaveError,
} from "./projectSaveError";
import TrackerConfirmDialog from "./TrackerConfirmDialog";
import { TrackerPlanningGroups } from "./TrackerPlanningGroups";
import { TrackerSprintDialog } from "./TrackerSprintDialog";
import { TrackerSprintSection } from "./TrackerSprintSection";
import type { SprintChanges } from "./trackerSprintApi";
import type {
	TrackerProject,
	TrackerSprint,
	TrackerVocabulary,
	WorkItem,
} from "./trackerTypes";
import { useProjectSprints } from "./useProjectSprints";
import type { MoveTask } from "./useTaskPlanning";

const GONE = "This sprint is no longer available.";
const CHANGED =
	"Someone else changed this sprint first. This is the latest version.";

interface Props {
	workspaceId: number;
	project: TrackerProject;
	/** All Tasks of the project. */
	items: WorkItem[];
	statuses: TrackerVocabulary[];
	onMoveTask: MoveTask;
	/** Loads the project and its Tasks again. */
	onReload: () => Promise<unknown>;
	onAddTask: (sprint: TrackerSprint | null) => void;
}

/** The project's open sprints and their Tasks; nothing while planning is off. */
export function TrackerSprintsPanel({
	workspaceId,
	project,
	items,
	statuses,
	onMoveTask,
	onReload,
	onAddTask,
}: Props) {
	const showToast = useShowToast();
	const headingId = useId();
	const { sprints, loaded, failed, reload, change, remove } = useProjectSprints(
		workspaceId,
		project,
	);
	const [creating, setCreating] = useState(false);
	const [editingId, setEditingId] = useState<number | null>(null);
	const [starting, setStarting] = useState(false);
	const startingRef = useRef(false);
	const [deleting, setDeleting] = useState<TrackerSprint | null>(null);
	/** Why the server refused the last save, in case the sprint is gone now. */
	const refusalRef = useRef<string | null>(null);
	const newSprintRef = useRef<HTMLButtonElement>(null);

	const enabled = project.sprintsEnabled ?? false;
	const canManage = project.canManage ?? false;
	const open = sprints.filter((sprint) => sprint.state !== "ended");
	const running = open.some((sprint) => sprint.state === "running");
	const editing = open.find((sprint) => sprint.id === editingId);
	const lostForm =
		(editingId !== null && !editing && (loaded || !enabled)) ||
		(creating && !enabled);

	// Someone deleted or ended the sprint, or turned planning off, under the form.
	useEffect(() => {
		if (!lostForm) return;
		showToast(
			refusalRef.current ??
				(enabled ? GONE : "Sprint planning is off for this project."),
			"error",
		);
		setEditingId(null);
		setCreating(false);
		if (newSprintRef.current) newSprintRef.current.focus();
		else focusPage();
	}, [lostForm, enabled, showToast]);

	useEffect(() => {
		if (!enabled) setDeleting(null);
	}, [enabled]);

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

	const start = async (sprint: TrackerSprint, button: HTMLButtonElement) => {
		if (startingRef.current) return;
		startingRef.current = true;
		setStarting(true);
		const heading = button
			.closest("section")
			?.querySelector<HTMLElement>("[data-planning-group]");
		try {
			await change(() =>
				api.startTrackerSprint(workspaceId, sprint.id, sprint.version),
			);
			// The button goes away.
			const { activeElement } = document;
			if (activeElement === button || activeElement === document.body) {
				heading?.focus();
			}
			showToast(`${sprint.name} started.`, "success");
			// The start took completed and canceled Tasks out of the sprint.
			void onReload();
		} catch (err) {
			showToast(
				failureStatus(err) === 404
					? GONE
					: versionedSaveError(err, "Couldn't start the sprint.", CHANGED),
				"error",
			);
		} finally {
			startingRef.current = false;
			setStarting(false);
		}
	};

	const confirmDelete = async ({ id, version }: TrackerSprint) => {
		setDeleting(null);
		try {
			await remove(id, () => api.deleteTrackerSprint(workspaceId, id, version));
			newSprintRef.current?.focus();
		} catch (err) {
			if (failureStatus(err) === 404) return showToast(GONE, "error");
			showToast(
				versionedSaveError(err, "Couldn't delete the sprint.", CHANGED),
				"error",
			);
		}
	};

	return (
		<section aria-labelledby={headingId} className="flex flex-col gap-3">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<h2 id={headingId} className="font-bold text-content text-md">
					Sprints
				</h2>
				{/* One button in one place, so focus can always return to it. */}
				{canManage && (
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
				)}
			</div>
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
					No sprints yet.{" "}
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
					onMoveTask={onMoveTask}
					onAddTask={onAddTask}
					renderSprint={(sprint, taskCount, rows) => (
						<TrackerSprintSection
							sprint={sprint}
							canManage={canManage}
							taskCount={taskCount}
							onStart={
								sprint.state === "planned" && !running
									? (button) => void start(sprint, button)
									: undefined
							}
							starting={starting}
							onEdit={() => {
								refusalRef.current = null;
								setEditingId(sprint.id);
							}}
							onDelete={() => setDeleting(sprint)}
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
			{deleting && (
				<TrackerConfirmDialog
					ariaLabel={`Delete ${deleting.name}`}
					title={`Delete ${deleting.name}?`}
					description={'Its tasks move to "No sprint".'}
					onConfirm={() => confirmDelete(deleting)}
					onCancel={() => setDeleting(null)}
				/>
			)}
		</section>
	);
}
