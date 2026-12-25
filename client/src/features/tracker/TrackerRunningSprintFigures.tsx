import { TrackerBurndown } from "./TrackerBurndown";
import { TrackerSprintReport } from "./TrackerSprintReport";
import type { TrackerSprint } from "./trackerTypes";

/** The running sprint's progress (#411) and burndown (#413). */
export function TrackerRunningSprintFigures({
	workspaceId,
	sprint,
	signals,
}: {
	workspaceId: number;
	sprint: TrackerSprint;
	/** What the figures depend on; a change loads them again. */
	signals: readonly unknown[];
}) {
	return (
		<>
			<TrackerSprintReport
				workspaceId={workspaceId}
				sprintId={sprint.id}
				signals={signals}
			/>
			<div className="mt-2">
				<TrackerBurndown
					workspaceId={workspaceId}
					sprintId={sprint.id}
					sprintName={sprint.name}
					ended={false}
					signals={signals}
				/>
			</div>
		</>
	);
}
