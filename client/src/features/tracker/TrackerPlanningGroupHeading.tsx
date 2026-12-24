import { tagClass } from "../../shared/atomClasses";
import { describeTotal } from "./estimateTime";
import { groupName } from "./sprintPlanning";
import type { TrackerSprint, WorkItem } from "./trackerTypes";

/** Name, state and size of one group on Planning; takes focus when a row is gone. */
export function TrackerPlanningGroupHeading({
	sprint,
	items,
	showEstimates,
}: {
	sprint: TrackerSprint | null;
	items: readonly WorkItem[];
	/** Adds the time its Tasks take (#410). */
	showEstimates: boolean;
}) {
	return (
		<div className="flex flex-wrap items-center gap-x-2 gap-y-1">
			<h3
				tabIndex={-1}
				data-planning-group={sprint?.id ?? "none"}
				className="rounded-sm font-bold text-content text-sm wrap-anywhere focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
			>
				{groupName(sprint)}
			</h3>
			{sprint?.state === "running" && (
				<span className={`${tagClass} bg-success-100 text-success-900`}>
					Running
				</span>
			)}
			{sprint?.overdue && (
				<span className={`${tagClass} bg-warning-100 text-warning-900`}>
					Overdue
				</span>
			)}
			<span className="text-muted text-xs tabular-nums">
				{items.length} {items.length === 1 ? "task" : "tasks"}
			</span>
			{showEstimates && (
				<span className="text-muted text-xs tabular-nums">
					{describeTotal(items)}
				</span>
			)}
		</div>
	);
}
