import { formatDueDate } from "../../shared/boardViewUtils";
import {
	GanttBarContent,
	GanttFeatureItem,
	GanttFeatureRow,
} from "../../shared/gantt";
import type { DateSpan } from "../../shared/gantt/ganttDates";
import type { getTrackerPalette } from "../../shared/trackerPalette";
import { TimelineDatePicker } from "./TimelineDatePicker";
import { TimelineLinkHandles } from "./TimelineLinks";
import { lowerFirst } from "./trackerDependencyConflicts";
import type { TimelineRow } from "./trackerTimelineModel";

function barLabel(
	row: TimelineRow,
	conflict?: string,
	risks: string[] = [],
): string {
	const { item, dates, percent, bar } = row;
	const parts = [
		`${item.key} ${item.title}: ${formatDueDate(dates!.start)} to ${formatDueDate(dates!.end)}, ${percent}% done`,
	];
	if (bar?.clippedStart) parts.push("starts before this view");
	if (bar?.clippedEnd) parts.push("ends after this view");
	for (const risk of risks) parts.push(lowerFirst(risk));
	if (conflict) parts.push(`dates conflict: ${lowerFirst(conflict)}`);
	return parts.join(", ");
}

/** What a bar shows; the first assignee's avatar, or none. */
function barContent(row: TimelineRow) {
	const first = row.item.assignees[0];
	return {
		hideZero: true,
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
	conflict,
	risks,
	palette,
	onPick,
	onOpen,
}: {
	row: TimelineRow;
	/** Why the task's start conflicts with a task it waits for. */
	conflict?: string;
	/** Other risks: outside its phase, held up by an unfinished task. */
	risks?: string[];
	palette: Palette;
	onPick?: (dates: DateSpan) => void;
	onOpen?: () => void;
}) {
	const barClass = `tracker-roadmap-bar ${row.item.status.category === "completed" ? "opacity-75 hover:opacity-100 focus-within:opacity-100" : ""} ${palette.ink} ${palette.roadmap}`;
	if (!row.dates && onPick)
		return (
			<GanttFeatureRow>
				<TimelineDatePicker
					barClass={barClass}
					content={barContent(row)}
					label={`${row.item.key} ${row.item.title}`}
					onPick={onPick}
				/>
			</GanttFeatureRow>
		);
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
				barActions={<TimelineLinkHandles item={row.item} bar={row.bar} />}
				id={row.item.key}
				start={row.dates.start}
				end={row.dates.end}
				label={barLabel(row, conflict, risks)}
				onOpen={onOpen}
				className={barClass}
			>
				<GanttBarContent {...row.dates} {...barContent(row)} />
			</GanttFeatureItem>
		</GanttFeatureRow>
	);
}
