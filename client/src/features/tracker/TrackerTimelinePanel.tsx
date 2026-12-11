import { type ComponentProps, useState } from "react";
import { buttonGhostClass } from "../../shared/atomClasses";
import { todayISODate } from "../../shared/boardViewUtils";
import { TrackerMilestoneForm } from "./TrackerMilestoneForm";
import { TrackerSegmented } from "./TrackerSegmented";
import { TrackerTimeline } from "./TrackerTimeline";
import { addDays, mondayOf } from "./trackerTimelineModel";
import type { TrackerProject, WorkItem } from "./trackerTypes";
import { useTrackerMilestones } from "./useTrackerMilestones";

const ZOOMS = [
	{ value: 14, label: "2 weeks" },
	{ value: 28, label: "4 weeks" },
];

/**
 * Timeline with its zoom and week navigation. The window starts on this
 * week's Monday; Previous / Next move by the window's length and Today (or a
 * zoom change) returns to the current week. Milestones load with the
 * project and can be added or removed here.
 */
export function TrackerTimelinePanel({
	workspaceId,
	project,
	itemsByPhase,
	onOpenItem,
	onReschedule,
}: {
	workspaceId: number;
	project: TrackerProject;
	itemsByPhase: Map<number | null, WorkItem[]>;
} & Pick<
	ComponentProps<typeof TrackerTimeline>,
	"onOpenItem" | "onReschedule"
>) {
	const [days, setDays] = useState(14);
	const [offset, setOffset] = useState(0);
	const today = todayISODate();
	const windowStart = addDays(mondayOf(today), offset * days);
	const milestones = useTrackerMilestones(workspaceId, project.id, project);

	return (
		<div>
			<div className="flex flex-wrap items-center gap-2 px-4 py-3 md:px-6">
				<TrackerSegmented
					label="Zoom"
					options={ZOOMS}
					value={days}
					onChange={(next) => {
						setDays(next);
						setOffset(0);
					}}
				/>
				<button
					type="button"
					className={buttonGhostClass}
					onClick={() => setOffset((o) => o - 1)}
				>
					Previous
				</button>
				<button
					type="button"
					className={buttonGhostClass}
					onClick={() => setOffset(0)}
				>
					Today
				</button>
				<button
					type="button"
					className={buttonGhostClass}
					onClick={() => setOffset((o) => o + 1)}
				>
					Next
				</button>
				<TrackerMilestoneForm onAdd={milestones.add} />
			</div>
			{milestones.error && (
				<p role="alert" className="px-4 text-error-700 text-sm md:px-6">
					{milestones.error}
				</p>
			)}
			<TrackerTimeline
				project={project}
				itemsByPhase={itemsByPhase}
				windowStart={windowStart}
				days={days}
				today={today}
				milestones={milestones.milestones}
				onRemoveMilestone={milestones.remove}
				onOpenItem={onOpenItem}
				onReschedule={onReschedule}
			/>
		</div>
	);
}
