import { ListEditorContext } from "./ListRow";
import { StaticTrackerRow } from "./TrackerPhaseSectionRows";
import { TrackerProjectEpicList } from "./TrackerProjectEpicList";
import TrackerProjectPhaseList from "./TrackerProjectPhaseList";
import type { TrackerProject } from "./trackerTypes";
import type { ProjectEpicFilter } from "./useProjectEpicFilter";
import type { ProjectEpics } from "./useProjectEpics";
import type { ProjectSprintFilter } from "./useProjectSprintFilter";
import type { TrackerProjectActions } from "./useTrackerProjectActions";
import type { TrackerProjectData } from "./useTrackerProjectData";

interface Props {
	project: TrackerProject;
	data: TrackerProjectData;
	epics: ProjectEpics;
	/** Its Tasks have passed the sprint filter too. */
	epicFilter: ProjectEpicFilter;
	sprintFilter: ProjectSprintFilter;
	actions: TrackerProjectActions;
	collapsedKeys: Set<string>;
	onToggleGroup: (key: string) => void;
	onAddTask: (phaseId: number | null, epicId?: number) => void;
}

/** The List view: Tasks by phase or by Epic, as far as the filters show. */
export function TrackerProjectList({
	project,
	data,
	epics,
	epicFilter,
	sprintFilter,
	actions,
	collapsedKeys,
	onToggleGroup,
	onAddTask,
}: Props) {
	const { filter, epic, grouping, items, itemsByPhase } = epicFilter;
	const filtered = filter !== null || sprintFilter.filter !== null;
	// The toolbar says that nothing matches and offers the way out.
	if (filtered && items.length === 0 && data.projectItems.length > 0) {
		return null;
	}
	if (grouping === "none")
		return (
			<ListEditorContext.Provider value={data.editors}>
				<div className="flex flex-col gap-1 px-4 pb-4 md:px-6">
					{items.map((item) => (
						<StaticTrackerRow key={item.key} item={item} />
					))}
					{!items.length && <p className="text-muted">No tasks yet.</p>}
					{epic?.state !== "done" && (
						<button
							type="button"
							className="self-start px-2 py-1 text-accent"
							onClick={() =>
								onAddTask(null, typeof filter === "number" ? filter : undefined)
							}
						>
							+ Add task
						</button>
					)}
				</div>
			</ListEditorContext.Provider>
		);
	if (grouping === "epic") {
		return (
			<TrackerProjectEpicList
				key={project.id}
				epics={epics}
				epicFilter={epicFilter}
				editors={data.editors}
				collapsedKeys={collapsedKeys}
				onToggleGroup={onToggleGroup}
				onAddTask={(epicId) => onAddTask(null, epicId)}
			/>
		);
	}
	return (
		<TrackerProjectPhaseList
			project={project}
			projectItemCount={data.projectItems.length}
			shownItemCount={items.length}
			itemsByPhase={itemsByPhase}
			allItemsByPhase={data.itemsByPhase}
			editors={data.editors}
			collapsedKeys={collapsedKeys}
			onTogglePhase={onToggleGroup}
			// Positions count every task of a phase, so hidden ones rule it out.
			onReorder={
				filtered
					? undefined
					: (phaseId, oldIndex, newIndex, itemKey) =>
							void data.reorderPhaseItems(phaseId, oldIndex, newIndex, itemKey)
			}
			onAddTask={
				epic?.state === "done"
					? undefined
					: (phaseId) =>
							onAddTask(
								phaseId,
								typeof filter === "number" ? filter : undefined,
							)
			}
			actions={actions}
		/>
	);
}
