import { formatDueDate } from "../../shared/boardViewUtils";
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
	days,
}: {
	row: TimelineRow;
	days: number;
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
						className={`relative h-5 overflow-hidden bg-primary-100 ${
							bar.clippedStart ? "rounded-l-none" : "rounded-l-full"
						} ${bar.clippedEnd ? "rounded-r-none" : "rounded-r-full"}`}
						style={{ gridColumn: `${bar.startCol + 1} / span ${bar.span}` }}
					>
						<div
							className="h-full bg-primary-500"
							style={{ width: `${row.percent}%` }}
						/>
					</div>
				) : (
					<span
						className="text-neutral-500 text-xs"
						style={{ gridColumn: `1 / span ${days}` }}
					>
						Outside this view
					</span>
				)}
			</div>
		</li>
	);
}
