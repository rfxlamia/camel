import { type RefObject, useEffect, useMemo } from "react";
import { api } from "../../api";
import { useShowToast } from "../../shared/ToastContext";
import { EpicDrawer } from "./EpicDrawer";
import { EpicManager } from "./EpicManager";
import { isVersionConflict, versionedSaveError } from "./projectSaveError";
import { type EpicDraft, TrackerEpicDialog } from "./TrackerEpicDialog";
import type {
	TrackerEpic,
	TrackerProject,
	TrackerVocabulary,
	WorkItem,
} from "./trackerTypes";
import type { PlanningFilter } from "./usePlanningFilter";
import type { ProjectEpics } from "./useProjectEpics";

/** Which of the Epic dialogs is open. */
export type EpicPanel =
	| { kind: "create" }
	| { kind: "manage"; focusId?: number }
	| { kind: "epic"; id: number; back?: boolean };

interface Props {
	workspaceId: number;
	project: TrackerProject;
	/** The workspace's projects, for moving an Epic. */
	projects: TrackerProject[];
	itemsByPhase: Map<number | null, WorkItem[]>;
	statuses: TrackerVocabulary[];
	epics: ProjectEpics;
	filter: PlanningFilter;
	panel: EpicPanel | null;
	onPanel: (panel: EpicPanel | null) => void;
	onAddTask: (epicId: number) => void;
	/** Loads the project and its Tasks again. */
	onReload: () => Promise<unknown>;
	/** What opened the dialog. */
	returnFocusRef: RefObject<HTMLElement | null>;
}

/** The dialogs of Planning's Epics: a new one, one's details, and all. */
export function TrackerEpicPanels({
	workspaceId,
	project,
	projects,
	itemsByPhase,
	statuses,
	epics,
	filter,
	panel,
	onPanel,
	onAddTask,
	onReload,
	returnFocusRef,
}: Props) {
	const showToast = useShowToast();
	const { loaded, change, remove } = epics;
	const shown =
		panel?.kind === "epic"
			? epics.epics.find(({ id }) => id === panel.id)
			: undefined;
	const gone = loaded && panel?.kind === "epic" && !shown;

	useEffect(() => {
		if (!gone) return;
		onPanel(null);
		showToast("That epic is no longer in this project.");
	}, [gone, onPanel, showToast]);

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

	const create = async ({ title, description }: EpicDraft) => {
		const created = await change(() =>
			api.createTrackerEpic(workspaceId, project.id, {
				title,
				...(description && { description }),
			}),
		);
		filter.remember(created.id);
		showToast(`${created.key} created`, "success");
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

	const reorderEpic = async (
		epic: TrackerEpic,
		afterEpicId: number | null,
		version: number,
	) => {
		try {
			await change(() =>
				api.updateTrackerEpic(workspaceId, epic.id, { version, afterEpicId }),
			);
		} catch (err) {
			showToast(
				isVersionConflict(err)
					? "Someone else changed this Epic first. The list shows the latest order."
					: versionedSaveError(
							err,
							"Couldn't move the Epic.",
							"Someone else changed this Epic first. The list shows the latest order.",
						),
				"error",
			);
		}
	};

	const close = () => onPanel(null);
	return (
		<>
			{panel?.kind === "create" && (
				<TrackerEpicDialog
					onSave={create}
					onClose={close}
					returnFocusRef={returnFocusRef}
				/>
			)}
			{panel?.kind === "manage" && (
				<EpicManager
					epics={epics}
					itemsByEpic={itemsByEpic}
					focusId={panel.focusId}
					onOpen={(id) => {
						filter.remember(id);
						onPanel({ kind: "epic", id, back: true });
					}}
					onClose={close}
					returnFocusRef={returnFocusRef}
				/>
			)}
			{panel?.kind === "epic" && shown && (
				<EpicDrawer
					key={shown.id}
					epic={shown}
					items={itemsByEpic.get(shown.id) ?? []}
					statuses={statuses}
					projects={projects}
					showEstimates={project.timeEstimatesEnabled ?? false}
					onAddTask={() => onAddTask(shown.id)}
					onMove={(epic, target) => void moveEpic(epic, target)}
					onShowInPlanning={() => filter.showOnly(shown.id)}
					onBack={
						panel.back
							? () => onPanel({ kind: "manage", focusId: shown.id })
							: undefined
					}
					siblings={epics.epics}
					onReorder={(after, version) => reorderEpic(shown, after, version)}
					save={(changes, version) =>
						change(() =>
							api.updateTrackerEpic(workspaceId, shown.id, {
								version,
								...changes,
							}),
						)
					}
					onClose={close}
					returnFocusRef={returnFocusRef}
				/>
			)}
		</>
	);
}
