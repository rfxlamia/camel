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

	return (
		<div className="px-3 py-1 md:px-4">
			{populated ? (
				<>
					<PlanningColumnLabels showEstimate={showEstimates} />
					<ul className="flex flex-col">{children}</ul>
				</>
			) : (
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

export function EmptyBacklog({ onAdd }: { onAdd: () => void }) {
	return (
		<section
			aria-label="No sprint"
			className="group-data-dragging/drop:rounded-md group-data-dragging/drop:border group-data-dragging/drop:border-dashed group-data-dragging/drop:border-primary-400 group-data-dragging/drop:bg-primary-50"
		>
			<button
				type="button"
				data-planning-group="none"
				className={`${buttonGhostClass} group-data-dragging/drop:hidden any-pointer-coarse:min-h-11`}
				onClick={onAdd}
			>
				<Plus size={14} aria-hidden />
				Add unscheduled task
			</button>
			<p className="hidden px-4 py-3 text-sm text-link group-data-dragging/drop:block">
				Drop here to remove from sprint
			</p>
		</section>
	);
}
