import { groupName } from "./sprintPlanning";
import type { TrackerSprint } from "./trackerTypes";

/** Name and size of one group on Planning; takes focus when a row is gone. */
export function TrackerPlanningGroupHeading({
	sprint,
	taskCount,
}: {
	sprint: TrackerSprint | null;
	taskCount: number;
}) {
	return (
		<div className="flex flex-wrap items-baseline gap-x-2">
			<h3
				tabIndex={-1}
				data-planning-group={sprint?.id ?? "none"}
				className="rounded-sm font-bold text-content text-sm wrap-anywhere focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
			>
				{groupName(sprint)}
			</h3>
			<span className="text-muted text-xs tabular-nums">
				{taskCount} {taskCount === 1 ? "task" : "tasks"}
			</span>
		</div>
	);
}
