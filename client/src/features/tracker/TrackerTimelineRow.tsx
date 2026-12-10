import { formatDueDate } from "../../shared/boardViewUtils";
import type { getTrackerPalette } from "../../shared/trackerPalette";
import type { TimelineRow } from "./trackerTimelineModel";

function barLabel(row: TimelineRow): string {
	const { item, dates, percent, bar } = row;
	const parts = [
		`${item.key} ${item.title}: ${formatDueDate(dates!.start)} to ${formatDueDate(dates!.end)}, ${percent}% done`,
	];
	if (bar?.clippedStart) parts.push("starts before this view");
	if (bar?.clippedEnd) parts.push("ends after this view");
	return parts.join(", ");
}

/** One item: title and assignee on the left, its bar on the day grid. */
export function TrackerTimelineRow({
	row,
	palette,
	days,
	todayCol,
}: {
	row: TimelineRow;
	palette: ReturnType<typeof getTrackerPalette>;
	days: number;
	/** Day column of today, or null when today is outside the window. */
	todayCol: number | null;
}) {
	const { item, bar } = row;
	return (
		<li className="grid grid-cols-[minmax(10rem,14rem)_1fr] items-center gap-3 py-1.5">
			<div className="min-w-0">
				<p className="truncate font-medium text-neutral-900 text-sm">
					{item.title}
				</p>
				<p className="truncate text-neutral-500 text-xs">
					<span>{row.assignee}</span>
					<span aria-hidden> · {row.percent}%</span>
				</p>
			</div>
			<div
				className="grid h-6 items-center"
				style={{ gridTemplateColumns: `repeat(${days}, minmax(0, 1fr))` }}
			>
				{bar ? (
					<div
						role="img"
						aria-label={barLabel(row)}
						title={barLabel(row)}
						className={`relative h-5 overflow-hidden outline outline-1 -outline-offset-1 outline-current ${palette.surface} ${palette.ink} ${
							bar.clippedStart ? "rounded-l-none" : "rounded-l-full"
						} ${bar.clippedEnd ? "rounded-r-none" : "rounded-r-full"}`}
						style={{
							gridColumn: `${bar.startCol + 1} / span ${bar.span}`,
							gridRow: 1,
						}}
					>
						<div
							className="h-full bg-current"
							style={{ width: `${row.percent}%` }}
						/>
					</div>
				) : (
					<span
						className="text-neutral-500 text-xs"
						style={{ gridColumn: `1 / span ${days}`, gridRow: 1 }}
					>
						Outside this view
					</span>
				)}
				{todayCol !== null && (
					<span
						aria-hidden
						data-testid="timeline-today"
						className="pointer-events-none z-10 h-6 w-px justify-self-center bg-error-500"
						style={{ gridColumn: todayCol + 1, gridRow: 1 }}
					/>
				)}
			</div>
		</li>
	);
}
