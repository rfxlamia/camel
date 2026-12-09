import { useState } from "react";
import { buttonGhostClass } from "../../shared/atomClasses";
import { todayISODate } from "../../shared/boardViewUtils";
import { TrackerSegmented } from "./TrackerSegmented";
import { TrackerTimeline } from "./TrackerTimeline";
import { addDays, mondayOf } from "./trackerTimelineModel";
import type { TrackerProject, WorkItem } from "./trackerTypes";

const ZOOMS = [
	{ value: 14, label: "2 weeks" },
	{ value: 28, label: "4 weeks" },
];

/**
 * Timeline with its zoom and week navigation. The window starts on this
 * week's Monday; Previous / Next move by the window's length and Today (or a
 * zoom change) returns to the current week.
 */
export function TrackerTimelinePanel({
	project,
	itemsByPhase,
}: {
	project: TrackerProject;
	itemsByPhase: Map<number | null, WorkItem[]>;
}) {
	const [days, setDays] = useState(14);
	const [offset, setOffset] = useState(0);
	const today = todayISODate();
	const windowStart = addDays(mondayOf(today), offset * days);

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
			</div>
			<TrackerTimeline
				project={project}
				itemsByPhase={itemsByPhase}
				windowStart={windowStart}
				days={days}
				today={today}
			/>
		</div>
	);
}
