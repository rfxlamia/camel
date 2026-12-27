import { Plus } from "lucide-react";
import { Children, type ReactNode } from "react";
import {
	buttonGhostClass,
	buttonSecondaryClass,
} from "../../shared/atomClasses";
import { PlanningColumnLabels } from "./TrackerPlanningRow";

/** The rows of one group on Planning, and the way to add one. */
export function TrackerPlanningTasks({
	name,
	emptyText,
	hidden,
	showEstimates,
	onAddTask,
	children,
}: {
	/** The group's name. */
	name: string;
	/** Says what goes here while it has no Tasks. */
	emptyText: string;
	/** The filter hides some of its Tasks. */
	hidden: boolean;
	showEstimates: boolean;
	onAddTask: () => void;
	/** One row for each Task that the filter leaves. */
	children: ReactNode;
}) {
	const populated = Children.count(children) > 0;
	const emptyBacklog = !populated && !hidden && name === "No sprint";
	return (
		<div className="px-3 py-1 md:px-4">
			{populated ? (
				<>
					<PlanningColumnLabels showEstimate={showEstimates} />
					<ul className="flex flex-col">{children}</ul>
				</>
			) : emptyBacklog ? null : (
				<p className="text-muted text-sm">
					{hidden ? "No matching tasks" : emptyText}
				</p>
			)}
			<button
				type="button"
				aria-label={`Add task to ${name}`}
				onClick={onAddTask}
				className={`${buttonGhostClass} any-pointer-coarse:min-h-11`}
			>
				{emptyBacklog ? (
					<span>
						<span className="font-normal text-muted">Drop tasks here or </span>
						add a task
					</span>
				) : (
					<>
						<Plus size={14} aria-hidden />
						Add task
					</>
				)}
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
