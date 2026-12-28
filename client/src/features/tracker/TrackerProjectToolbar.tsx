import { Flag, Target } from "lucide-react";
import { type ReactNode, useState } from "react";
import { buttonSecondaryClass } from "../../shared/atomClasses";
import { SegmentedControl } from "../../shared/SegmentedControl";
import { TrackerPropertyPicker } from "../../shared/TrackerPropertyPicker";
import { Select } from "../../shared/ui";
import type { IdFilter } from "./projectFilter";
import { PROJECT_VIEW_OPTIONS } from "./projectViewPrefs";
import type { ProjectEpicFilter } from "./useProjectEpicFilter";
import type { ProjectEpics } from "./useProjectEpics";
import type { ProjectSprintFilter } from "./useProjectSprintFilter";
import type { ProjectView } from "./useProjectView";

interface Props {
	boardTools?: ReactNode;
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
	boardTools,
	onViewChange,
	epics: { epics },
	epicFilter: { filter, epic, setFilter, items },
	sprintFilter,
	hasTasks,
}: Props) {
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
				{boardTools}
				{view === "timeline" && offersFilter && (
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
				{view === "timeline" && sprintFilter.enabled && (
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

function BoardFilterPicker({
	kind,
	filter,
	setFilter,
	items,
}: {
	kind: "Epic" | "sprint";
	filter: IdFilter | null;
	setFilter: (next: IdFilter | null) => void;
	items: { id: number; label: string }[];
}) {
	const [open, setOpen] = useState(false);
	const epic = kind === "Epic";
	const all = epic ? "All epics" : "All sprints";
	const options = [
		{ id: "all", label: all, selected: filter === null },
		{ id: "none", label: `No ${kind}`, selected: filter === "none" },
		...items.map(({ id, label }) => ({
			id: String(id),
			label,
			selected: filter === id,
		})),
	];
	const current =
		options.find((option) => option.selected)?.label ?? `Selected ${kind}`;
	return (
		<div
			data-owns-escape={open ? "" : undefined}
			className={
				epic
					? "w-full"
					: "max-w-40 [&_button[aria-haspopup]]:min-h-9 [&_button[aria-haspopup]]:text-sm [&_button[aria-haspopup]]:font-semibold max-sm:[&_.absolute]:-left-20"
			}
			onBlur={(event) => {
				if (
					event.relatedTarget &&
					!event.currentTarget.contains(event.relatedTarget)
				)
					setOpen(false);
			}}
		>
			<TrackerPropertyPicker
				size="row"
				inFlow={epic}
				fitViewport={!epic}
				triggerLabel={`Filter by ${kind}`}
				triggerTitle={current}
				placeholder={all}
				emptyText={current}
				icon={
					epic ? (
						<Target size={14} aria-hidden />
					) : (
						<Flag size={14} aria-hidden />
					)
				}
				searchPlaceholder={epic ? "Search epics" : "Search sprints"}
				options={options}
				open={open}
				onOpenChange={setOpen}
				numberKeys={false}
				onSelect={(id) => setFilter(id === "all" ? null : toFilter(id))}
			/>
		</div>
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
				<BoardFilterPicker
					kind="Epic"
					filter={filter}
					setFilter={setFilter}
					items={epics.map(({ id, key, title }) => ({
						id,
						label: `${key} ${title}`,
					}))}
				/>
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
			<BoardFilterPicker
				kind="sprint"
				filter={sprintFilter.filter}
				setFilter={sprintFilter.setFilter}
				items={sprintFilter.sprints.map(({ id, name }) => ({
					id,
					label: name,
				}))}
			/>
		) : null,
	};
}
