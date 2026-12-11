import { Check } from "lucide-react";
import { formatDueRange } from "../../shared/boardViewUtils";
import { UserAvatar } from "../../shared/UserAvatar";
import type { TimelineRow } from "./trackerTimelineModel";

/**
 * What a timeline bar shows (Kanbo style): its progress as a light fill, then
 * the first assignee, the item's own dates, its percent and a check when done.
 * All of it is visual; the bar's label carries the same facts. A one-day bar
 * is narrow, so it clips the content from the right.
 */
export function TrackerGanttBarContent({ row }: { row: TimelineRow }) {
	const { item, dates, percent } = row;
	const first = item.assignees[0];
	return (
		<>
			<span
				className="absolute inset-y-0 left-0 bg-current opacity-20"
				style={{ width: `${percent}%` }}
			/>
			<span className="relative flex h-full min-w-0 items-center gap-1.5 px-1.5 text-xs">
				{first && (
					<span data-testid="gantt-bar-avatar" className="shrink-0">
						<UserAvatar
							userId={first.id}
							name={first.displayName || first.username}
							size={20}
						/>
					</span>
				)}
				<span
					data-testid="gantt-bar-range"
					className="min-w-0 flex-1 truncate font-medium tabular-nums"
				>
					{dates && formatDueRange(dates.start, dates.end)}
				</span>
				<span data-testid="gantt-bar-percent" className="shrink-0 tabular-nums">
					{percent}%
				</span>
				{item.status.category === "completed" && (
					<Check
						data-testid="gantt-bar-done"
						aria-hidden
						className="size-3.5 shrink-0"
						strokeWidth={3}
					/>
				)}
			</span>
		</>
	);
}
