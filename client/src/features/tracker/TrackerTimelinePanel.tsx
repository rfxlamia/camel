import { ChevronLeft, ChevronRight } from "lucide-react";
import { type ComponentProps, useState } from "react";
import { buttonGhostClass } from "../../shared/atomClasses";
import { formatDueDate, todayISODate } from "../../shared/boardViewUtils";
import { addDays, dayDiff, mondayOf } from "../../shared/gantt/ganttDates";
import { TrackerMilestoneForm } from "./TrackerMilestoneForm";
import { TrackerSegmented } from "./TrackerSegmented";
import { TrackerTimeline } from "./TrackerTimeline";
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
	const firstMonday = mondayOf(today);
	const windowStart = addDays(firstMonday, offset * days);
	const windowEnd = addDays(windowStart, days - 1);
	const milestones = useTrackerMilestones(workspaceId, project.id, project);

	return (
		<>
			<div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 px-4 pb-3 @min-[48rem]/project:justify-end @min-[48rem]/project:py-3 @min-[48rem]/project:pl-0 md:px-6 any-pointer-coarse:[&_button]:min-h-11 any-pointer-coarse:[&_button]:min-w-11 any-pointer-coarse:[&_input]:min-h-11">
				<TrackerSegmented
					label="Zoom"
					options={ZOOMS}
					value={days}
					onChange={(next) => {
						setDays(next);
						setOffset(0);
					}}
				/>
				<div
					role="group"
					aria-label="Calendar navigation"
					className="flex flex-wrap items-center gap-0.5"
				>
					<button
						type="button"
						aria-label="Previous"
						title="Previous"
						className={`min-h-9 ${buttonGhostClass}`}
						onClick={() => setOffset((o) => o - 1)}
					>
						<ChevronLeft aria-hidden className="size-4" />
					</button>
					<div
						aria-live="polite"
						className="text-center text-neutral-800 text-sm"
					>
						<p className="tabular-nums">
							{formatDueDate(windowStart)} to {formatDueDate(windowEnd)}
						</p>
						{today >= windowStart && today <= windowEnd && (
							<span className="sr-only">, today is {formatDueDate(today)}</span>
						)}
					</div>
					<button
						type="button"
						aria-label="Next"
						title="Next"
						className={`min-h-9 ${buttonGhostClass}`}
						onClick={() => setOffset((o) => o + 1)}
					>
						<ChevronRight aria-hidden className="size-4" />
					</button>
					<button
						type="button"
						className="inline-flex min-h-9 shrink-0 items-center rounded-full bg-ink px-3 text-sm font-semibold text-white shadow-sm hover:bg-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
						onClick={() => setOffset(0)}
					>
						Today
					</button>
				</div>
				<TrackerMilestoneForm
					defaultDate={
						today >= windowStart && today <= windowEnd ? today : windowStart
					}
					onAdd={async (name, startDate, endDate) => {
						await milestones.add(name, startDate, endDate);
						setOffset(Math.floor(dayDiff(firstMonday, startDate) / days));
					}}
				/>
			</div>
			{milestones.error && (
				<p
					role="alert"
					className="col-span-full px-4 text-error-700 text-sm md:px-6"
				>
					{milestones.error}
				</p>
			)}
			<div className="col-span-full min-w-0">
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
		</>
	);
}
