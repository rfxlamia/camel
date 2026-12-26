import { Plus } from "lucide-react";
import {
	buttonGhostClass,
	buttonSecondaryClass,
} from "../../shared/atomClasses";
import { groupName, type PlanningGroup } from "./sprintPlanning";
import type { PlanningChoice } from "./TrackerPlanningMenu";
import { PlanningColumnLabels, TrackerPlanningRow } from "./TrackerPlanningRow";
import type { TrackerEpic, TrackerVocabulary, WorkItem } from "./trackerTypes";

/** The rows of one group on Planning, and the way to add one. */
export function TrackerPlanningTasks({
	group: { sprint, items },
	hidden,
	epics,
	statuses,
	showEstimates,
	choicesOf,
	onMenuLost,
	onAddTask,
}: {
	/** With only the Tasks that the filter leaves. */
	group: PlanningGroup;
	/** The filter hides some of its Tasks. */
	hidden: boolean;
	epics: ReadonlyMap<number, TrackerEpic>;
	statuses: TrackerVocabulary[];
	showEstimates: boolean;
	choicesOf: (item: WorkItem, index: number) => PlanningChoice[];
	onMenuLost: (item: WorkItem) => void;
	onAddTask: () => void;
}) {
	return (
		<div className="px-3 pt-2 pb-2.5 md:px-4">
			{items.length > 0 ? (
				<>
					<PlanningColumnLabels showEstimate={showEstimates} />
					<ul className="flex flex-col">
						{items.map((item, index) => (
							<TrackerPlanningRow
								key={item.key}
								item={item}
								epics={epics}
								statuses={statuses}
								showEstimate={showEstimates}
								choices={choicesOf(item, index)}
								onMenuLost={() => onMenuLost(item)}
							/>
						))}
					</ul>
				</>
			) : (
				<p className="text-muted text-sm">
					{hidden
						? "No matching tasks"
						: sprint
							? "No tasks yet."
							: "Open tasks that are in no sprint show up here."}
				</p>
			)}
			<button
				type="button"
				aria-label={`Add task to ${groupName(sprint)}`}
				onClick={onAddTask}
				className={`${buttonGhostClass} mt-2 any-pointer-coarse:min-h-11`}
			>
				<Plus size={14} aria-hidden />
				Add task
			</button>
		</div>
	);
}

/** The filters leave no Task in any group. */
export function NothingMatches({ onClear }: { onClear: () => void }) {
	return (
		<div
			role="status"
			className="flex flex-wrap items-center gap-x-3 gap-y-2 text-muted text-sm"
		>
			No tasks match these filters.
			<button
				type="button"
				onClick={onClear}
				className={`${buttonSecondaryClass} any-pointer-coarse:min-h-11`}
			>
				Clear filters
			</button>
		</div>
	);
}
