import { useRef, useState } from "react";
import { focusPlanningGroup } from "./focusPage";
import { isClosedTask } from "./sprintPlanning";
import { TrackerPlanningGroupHeading } from "./TrackerPlanningGroupHeading";
import {
	PlanningRowSpacer,
	PlanningTaskLink,
	PlanningTaskMenu,
} from "./TrackerPlanningRow";
import { NothingMatches, TrackerPlanningTasks } from "./TrackerPlanningTasks";
import {
	planningGroupClass,
	planningHeaderClass,
} from "./TrackerSprintSection";
import type {
	TrackerEpic,
	TrackerProject,
	TrackerVocabulary,
	WorkItem,
} from "./trackerTypes";
import type { PlanningFilter } from "./usePlanningFilter";

const NAME = "Open tasks";

interface Props {
	project: TrackerProject;
	itemsByPhase: Map<number | null, WorkItem[]>;
	statuses: TrackerVocabulary[];
	epics: ReadonlyMap<number, TrackerEpic>;
	filter: PlanningFilter;
	onAddTask: () => void;
}

/** Planning without sprints: the project's open Tasks, in the List's order. */
export function TrackerOpenTasks({
	project,
	itemsByPhase,
	statuses,
	epics,
	filter,
	onAddTask,
}: Props) {
	const rootRef = useRef<HTMLDivElement>(null);
	const [open, setOpen] = useState(true);
	const showEstimates = project.timeEstimatesEnabled ?? false;
	const items = [...project.phases.map(({ id }) => id), null]
		.flatMap((phaseId) => itemsByPhase.get(phaseId) ?? [])
		.filter((item) => !item.parent && !isClosedTask(item));
	const shown = items.filter(filter.shows);

	return (
		<div ref={rootRef} className="flex flex-col gap-3">
			{items.length > 0 && shown.length === 0 && (
				<NothingMatches
					onClear={() => {
						filter.clearAll();
						focusPlanningGroup(rootRef.current);
					}}
				/>
			)}
			<section aria-label={NAME} className={planningGroupClass}>
				<div className={planningHeaderClass}>
					<TrackerPlanningGroupHeading
						name={NAME}
						items={items}
						shown={filter.active ? shown.length : undefined}
						showEstimates={showEstimates}
						open={open}
						onToggle={() => setOpen(!open)}
					/>
				</div>
				{open && (
					<TrackerPlanningTasks
						name={NAME}
						emptyText="Open tasks of this project show up here."
						hidden={shown.length < items.length}
						showEstimates={showEstimates}
						onAddTask={onAddTask}
					>
						{shown.map((item) => (
							<li
								data-testid={`tracker-row-${item.key}`}
								key={item.key}
								className="flex items-center gap-1"
							>
								<PlanningRowSpacer />
								<PlanningTaskLink
									item={item}
									epics={epics}
									statuses={statuses}
									showEstimate={showEstimates}
								/>
								<PlanningTaskMenu item={item} />
							</li>
						))}
					</TrackerPlanningTasks>
				)}
			</section>
		</div>
	);
}
