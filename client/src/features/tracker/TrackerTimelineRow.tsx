import { formatDueDate } from "../../shared/boardViewUtils";
import {
	GanttBarContent,
	GanttFeatureItem,
	GanttFeatureRow,
} from "../../shared/gantt";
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

/** What a bar shows; the first assignee's avatar, or none. */
function barContent(row: TimelineRow) {
	const first = row.item.assignees[0];
	return {
		start: row.dates!.start,
		end: row.dates!.end,
		percent: row.percent,
		completed: row.item.status.category === "completed",
		assignee: first
			? { id: first.id, name: first.displayName || first.username }
			: null,
	};
}

type Palette = ReturnType<typeof getTrackerPalette>;

/** One item's timeline row: its bar, or why it has none here. */
export function TrackerTimelineRow({
	row,
	palette,
	onOpen,
}: {
	row: TimelineRow;
	palette: Palette;
	onOpen?: () => void;
}) {
	if (!row.dates || !row.bar) {
		return (
			<GanttFeatureRow>
				<span className="sticky left-2 px-2 text-neutral-500 text-xs">
					{row.dates ? "Outside this view" : "No dates"}
				</span>
			</GanttFeatureRow>
		);
	}
	return (
		<GanttFeatureRow>
			<GanttFeatureItem
				id={row.item.key}
				start={row.dates.start}
				end={row.dates.end}
				label={barLabel(row)}
				onOpen={onOpen}
				className={`tracker-roadmap-bar ${palette.ink} ${palette.roadmap}`}
			>
				<GanttBarContent {...barContent(row)} />
			</GanttFeatureItem>
		</GanttFeatureRow>
	);
}
