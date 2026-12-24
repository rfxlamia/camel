import { Plus } from "lucide-react";
import { buttonSecondaryClass } from "../../shared/atomClasses";
import { SegmentedControl } from "../../shared/SegmentedControl";
import { Select } from "../../shared/ui";
import type { EpicFilter, ProjectEpicFilter } from "./useProjectEpicFilter";
import type { ProjectEpics } from "./useProjectEpics";
import type { ProjectView } from "./useProjectView";

interface Props {
	view: ProjectView;
	onViewChange: (view: ProjectView) => void;
	epics: ProjectEpics;
	epicFilter: ProjectEpicFilter;
	/** The project has Tasks, so an empty view is the filter's doing. */
	hasTasks: boolean;
	onAddTask: () => void;
}

/** View switch of a project page, with the Epic filter and the List's grouping. */
export function TrackerProjectToolbar({
	view,
	onViewChange,
	epics: { epics },
	epicFilter: { filter, epic, setFilter, grouping, setGrouping, items },
	hasTasks,
	onAddTask,
}: Props) {
	const showsTasks = view !== "planning";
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
						onChange={({ target: { value } }) =>
							setFilter(
								value === "" || value === "none"
									? ((value || null) as EpicFilter | null)
									: Number(value),
							)
						}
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
			{showsTasks && filter !== null && hasTasks && items.length === 0 && (
				<div
					role="status"
					className="flex flex-wrap items-center gap-x-3 gap-y-2 text-muted text-sm"
				>
					No tasks match this Epic filter.
					<button
						type="button"
						onClick={() => setFilter(null)}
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
