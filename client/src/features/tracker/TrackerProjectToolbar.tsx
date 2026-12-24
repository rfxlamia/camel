import { Plus } from "lucide-react";
import { buttonSecondaryClass } from "../../shared/atomClasses";
import { SegmentedControl } from "../../shared/SegmentedControl";
import { Select } from "../../shared/ui";
import type { IdFilter } from "./projectFilter";
import type { ProjectEpicFilter } from "./useProjectEpicFilter";
import type { ProjectEpics } from "./useProjectEpics";
import type { ProjectSprintFilter } from "./useProjectSprintFilter";
import type { ProjectView } from "./useProjectView";

interface Props {
	view: ProjectView;
	onViewChange: (view: ProjectView) => void;
	epics: ProjectEpics;
	/** Its Tasks have passed the sprint filter too. */
	epicFilter: ProjectEpicFilter;
	sprintFilter: ProjectSprintFilter;
	/** The project has Tasks, so an empty view is the filter's doing. */
	hasTasks: boolean;
	onAddTask: () => void;
}

/** What a filter's select says: all Tasks, those without, or one id. */
const toFilter = (value: string): IdFilter | null =>
	value === "" || value === "none"
		? ((value || null) as IdFilter | null)
		: Number(value);

/** View switch of a project page, with the sprint and Epic filters and the List's grouping. */
export function TrackerProjectToolbar({
	view,
	onViewChange,
	epics: { epics },
	epicFilter: { filter, epic, setFilter, grouping, setGrouping, items },
	sprintFilter,
	hasTasks,
	onAddTask,
}: Props) {
	const showsTasks = view !== "planning";
	const filtered = filter !== null || sprintFilter.filter !== null;
	const offersFilter = epics.length > 0 || filter !== null;

	return (
		<div className="flex flex-col gap-3 px-4 py-3 md:px-6 any-pointer-coarse:[&_button]:min-h-11 any-pointer-coarse:[&_button]:min-w-11">
			<div className="flex flex-wrap items-center gap-x-4 gap-y-2">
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
						onChange={onViewChange}
					/>
				</div>
				{showsTasks && offersFilter && (
					<Select
						variant="toolbar"
						aria-label="Filter by Epic"
						value={filter ?? ""}
						onChange={({ target: { value } }) => setFilter(toFilter(value))}
						className="w-56 max-w-full"
					>
						<option value="">All tasks</option>
						<option value="none">No Epic</option>
						{typeof filter === "number" && !epic && (
							<option value={filter}>Selected Epic</option>
						)}
						{epics.map(({ id, key, title }) => (
							<option key={id} value={id}>
								{key} {title}
							</option>
						))}
					</Select>
				)}
				{showsTasks && sprintFilter.enabled && (
					<Select
						variant="toolbar"
						aria-label="Filter by sprint"
						value={sprintFilter.filter ?? ""}
						onChange={({ target: { value } }) =>
							sprintFilter.setFilter(toFilter(value))
						}
						className="w-44 max-w-full"
					>
						<option value="">All sprints</option>
						<option value="none">No sprint</option>
						{typeof sprintFilter.filter === "number" &&
							!sprintFilter.sprints.some(
								({ id }) => id === sprintFilter.filter,
							) && <option value={sprintFilter.filter}>Selected sprint</option>}
						{sprintFilter.sprints.map(({ id, name }) => (
							<option key={id} value={id}>
								{name}
							</option>
						))}
					</Select>
				)}
				{view === "list" && (offersFilter || grouping === "epic") && (
					<SegmentedControl
						label="Group by"
						options={[
							{ value: "phase", label: "By phase" },
							{ value: "epic", label: "By Epic" },
						]}
						value={grouping}
						onChange={setGrouping}
					/>
				)}
			</div>
			{showsTasks && filtered && hasTasks && items.length === 0 && (
				<div
					role="status"
					className="flex flex-wrap items-center gap-x-3 gap-y-2 text-muted text-sm"
				>
					{sprintFilter.filter === null
						? "No tasks match this Epic filter."
						: "No tasks match these filters."}
					<button
						type="button"
						onClick={sprintFilter.clearAll}
						className={buttonSecondaryClass}
					>
						Show all tasks
					</button>
					{view === "list" && epic?.state !== "done" && (
						<button
							type="button"
							onClick={onAddTask}
							className={buttonSecondaryClass}
						>
							<Plus size={14} aria-hidden />
							Add task
						</button>
					)}
				</div>
			)}
		</div>
	);
}
