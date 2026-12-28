import type { ChangeEvent } from "react";
import { buttonSecondaryClass } from "../../shared/atomClasses";
import { SegmentedControl } from "../../shared/SegmentedControl";
import { Select } from "../../shared/ui";
import type { IdFilter } from "./projectFilter";
import { PROJECT_VIEW_OPTIONS } from "./projectViewPrefs";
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
}

/** What a filter's select says: all Tasks, those without, or one id. */
const toFilter = (value: string): IdFilter | null =>
	value === "" || value === "none"
		? ((value || null) as IdFilter | null)
		: Number(value);

/** View switch of a project page, with the sprint and Epic filters. */
export function TrackerProjectToolbar({
	view,
	onViewChange,
	epics: { epics },
	epicFilter,
	sprintFilter,
	hasTasks,
}: Props) {
	const { filter, items } = epicFilter;
	const showsTasks =
		view !== "planning" && view !== "overview" && view !== "reports";
	const filtered = filter !== null || sprintFilter.filter !== null;
	const offersFilter = epics.length > 0 || filter !== null;

	return (
		<div className="flex min-w-0 flex-col gap-3 px-4 py-3 md:px-6 any-pointer-coarse:[&_button]:min-h-11 any-pointer-coarse:[&_button]:min-w-11">
			<div className="flex flex-wrap items-center gap-x-4 gap-y-2">
				<div data-tour="views" className="w-fit max-w-full overflow-x-auto">
					<SegmentedControl
						label="View"
						options={[...PROJECT_VIEW_OPTIONS]}
						value={view}
						onChange={onViewChange}
					/>
				</div>
				{view === "timeline" && offersFilter && (
					<EpicSelect epics={epics} epicFilter={epicFilter} />
				)}
				{view === "timeline" && sprintFilter.enabled && (
					<SprintSelect sprintFilter={sprintFilter} />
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
				</div>
			)}
		</div>
	);
}

function EpicSelect({
	epics,
	epicFilter: { filter, epic, setFilter },
	board = false,
}: {
	epics: ProjectEpics["epics"];
	epicFilter: ProjectEpicFilter;
	board?: boolean;
}) {
	return (
		<Select
			variant="toolbar"
			aria-label="Filter by Epic"
			value={filter ?? ""}
			onChange={({ target: { value } }) => setFilter(toFilter(value))}
			className="w-56 max-w-full"
		>
			<option value="">{board ? "All epics" : "All tasks"}</option>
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
	);
}
function SprintSelect({
	sprintFilter,
	board = false,
}: {
	sprintFilter: ProjectSprintFilter;
	board?: boolean;
}) {
	const props = {
		"aria-label": "Filter by sprint",
		value: sprintFilter.filter ?? "",
		onChange: (event: ChangeEvent<HTMLSelectElement>) =>
			sprintFilter.setFilter(toFilter(event.target.value)),
	};
	const options = (
		<>
			<option value="">All sprints</option>
			<option value="none">No sprint</option>
			{typeof sprintFilter.filter === "number" &&
				!sprintFilter.sprints.some(({ id }) => id === sprintFilter.filter) && (
					<option value={sprintFilter.filter}>Selected sprint</option>
				)}
			{sprintFilter.sprints.map(({ id, name }) => (
				<option key={id} value={id}>
					{name}
				</option>
			))}
		</>
	);
	return board ? (
		<select
			{...props}
			title={sprintFilter.sprint?.name}
			className="[field-sizing:content] min-h-9 max-w-40 cursor-pointer truncate rounded-md border-0 bg-transparent px-2 text-sm font-semibold text-muted hover:bg-subtle focus-visible:outline-2 focus-visible:outline-primary-600 any-pointer-coarse:min-h-11"
		>
			{options}
		</select>
	) : (
		<Select {...props} variant="toolbar" className="w-44 max-w-full">
			{options}
		</Select>
	);
}

export function projectBoardFilters(
	{ epics }: ProjectEpics,
	epicFilter: ProjectEpicFilter,
	sprintFilter: ProjectSprintFilter,
) {
	const { filter, epic, setFilter } = epicFilter;
	return {
		epicPicker:
			epics.length > 0 || filter !== null ? (
				<EpicSelect board epics={epics} epicFilter={epicFilter} />
			) : null,
		activeEpic:
			filter === null
				? undefined
				: {
						name:
							filter === "none" ? "No Epic" : (epic?.title ?? "Selected Epic"),
						clear: () => setFilter(null),
					},
		sprintPicker: sprintFilter.enabled ? (
			<SprintSelect board sprintFilter={sprintFilter} />
		) : null,
	};
}
