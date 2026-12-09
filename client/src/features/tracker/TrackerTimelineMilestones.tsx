import { formatDueDate } from "../../shared/boardViewUtils";
import { placeMilestones } from "./trackerTimelineModel";
import type { TrackerMilestone } from "./trackerTypes";

/**
 * Milestone row under the day header: a diamond and name at each in-view
 * milestone's date, with a remove button when `onRemove` is given.
 */
export function TrackerTimelineMilestones({
	milestones,
	windowStart,
	days,
	onRemove,
}: {
	milestones: TrackerMilestone[];
	windowStart: string;
	days: number;
	onRemove?: (milestone: TrackerMilestone) => void;
}) {
	const placed = placeMilestones(milestones, windowStart, days);
	if (placed.length === 0) return null;
	return (
		<div className="grid grid-cols-[minmax(10rem,14rem)_1fr] gap-3 border-neutral-200 border-b py-2">
			<p className="font-semibold text-neutral-900 text-sm">Milestones</p>
			<ul
				aria-label="Milestones"
				className="grid items-start gap-y-1"
				style={{ gridTemplateColumns: `repeat(${days}, minmax(0, 1fr))` }}
			>
				{placed.map(({ milestone, col }) => (
					<li
						key={milestone.id}
						className="flex min-w-0 flex-col items-center text-center"
						style={{ gridColumn: col + 1 }}
						title={`${milestone.name}, ${formatDueDate(milestone.date)}`}
					>
						<span
							aria-hidden
							className="h-3 w-3 rotate-45 rounded-sm bg-warning-500"
						/>
						<span className="w-full truncate text-neutral-800 text-xs">
							{milestone.name}
						</span>
						<span className="sr-only">, {formatDueDate(milestone.date)}</span>
						{onRemove && (
							<button
								type="button"
								aria-label={`Remove milestone ${milestone.name}`}
								className="rounded px-1 text-neutral-500 text-xs hover:bg-neutral-100 hover:text-neutral-800"
								onClick={() => onRemove(milestone)}
							>
								×
							</button>
						)}
					</li>
				))}
			</ul>
		</div>
	);
}
