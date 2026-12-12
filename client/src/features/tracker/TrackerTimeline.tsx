import { useId } from "react";
import { formatDueDate, formatDueRange } from "../../shared/boardViewUtils";
import {
	GanttBarContent,
	GanttColumns,
	GanttDragArea,
	GanttFeatureItem,
	GanttFeatureList,
	GanttFeatureListGroup,
	GanttFeatureRow,
	GanttHeader,
	GanttMarker,
	GanttProvider,
	GanttSidebar,
	GanttSidebarGroup,
	GanttTimeline,
	GanttToday,
	ganttMilestoneLaneClass,
} from "../../shared/gantt";
import { getTrackerPalette } from "../../shared/trackerPalette";
import { TrackerProgressChip } from "./TrackerProgressBar";
import { TrackerRoadmapItem } from "./TrackerRoadmapItem";
import "./trackerRoadmap.css";
import type { DragMode } from "../../shared/gantt/ganttDates";
import {
	buildTimeline,
	layoutMilestoneLabels,
	placeMilestones,
	type TimelineRow,
} from "./trackerTimelineModel";
import type {
	TrackerMilestone,
	TrackerProject,
	WorkItem,
} from "./trackerTypes";

interface TrackerTimelineProps {
	project: TrackerProject;
	itemsByPhase: Map<number | null, WorkItem[]>;
	/** First day shown (`YYYY-MM-DD`). */
	windowStart: string;
	/** Days shown: 14 or 28. */
	days: number;
	/** Today (`YYYY-MM-DD`); a line marks it when it is in the window. */
	today: string;
	milestones?: TrackerMilestone[];
	onRemoveMilestone?: (milestone: TrackerMilestone) => void;
	/** Opens an item's detail from its bar or title. */
	onOpenItem?: (item: WorkItem) => void;
	/** Saves a dragged bar; `days` is whole days moved. */
	onReschedule?: (item: WorkItem, mode: DragMode, days: number) => void;
}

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
function ItemRow({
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

/**
 * Project timeline on a vendored Kibo gantt: phase groups (phase order, then
 * No phase) in the sidebar, each item's bar on the day grid beside it.
 */
export function TrackerTimeline({
	project,
	itemsByPhase,
	windowStart,
	days,
	today,
	milestones = [],
	onRemoveMilestone,
	onOpenItem,
	onReschedule,
}: TrackerTimelineProps) {
	const idBase = useId();
	const timeline = buildTimeline(project, itemsByPhase, windowStart, days);
	const { markers, rowCount } = layoutMilestoneLabels(
		placeMilestones(milestones, windowStart, days),
		days,
	);
	const groups = timeline.groups.map((g) => ({
		...g,
		labelId: `${idBase}-phase-${g.key}`,
		palette: getTrackerPalette(g.phaseId),
		all: [...g.rows, ...g.unscheduled],
	}));
	const open = onOpenItem && ((item: WorkItem) => () => onOpenItem(item));
	const rows = (
		<GanttFeatureList>
			{groups.map((g) => (
				<GanttFeatureListGroup
					key={g.key}
					labelId={g.labelId}
					bandClassName={g.palette.surface}
				>
					{g.all.map((row) => (
						<ItemRow
							key={row.item.key}
							row={row}
							palette={g.palette}
							onOpen={open?.(row.item)}
						/>
					))}
				</GanttFeatureListGroup>
			))}
		</GanttFeatureList>
	);
	const itemByKey = (key: string) =>
		groups.flatMap((g) => g.all).find((row) => row.item.key === key)?.item;

	return (
		<div className="px-4 pb-8 md:px-6">
			<GanttProvider
				windowStart={windowStart}
				days={days}
				milestoneRows={Math.max(1, rowCount)}
			>
				<GanttSidebar
					itemCount={groups.reduce(
						(count, group) => count + group.all.length,
						0,
					)}
				>
					{groups.map((g) => (
						<GanttSidebarGroup
							key={g.key}
							labelId={g.labelId}
							name={g.name}
							count={g.all.length}
							dotClassName={g.palette.dot}
							bandClassName={g.palette.surface}
							aside={<TrackerProgressChip rollup={g.rollup} />}
						>
							{g.all.map((row) => (
								<TrackerRoadmapItem
									key={row.item.key}
									row={row}
									toneClass={g.palette.ink}
									onOpen={open?.(row.item)}
								/>
							))}
						</GanttSidebarGroup>
					))}
				</GanttSidebar>
				<GanttTimeline>
					<GanttHeader today={today} />
					<GanttColumns />
					<div aria-hidden className={ganttMilestoneLaneClass} />
					{rowCount > 0 && (
						<ul
							aria-label="Milestones"
							className="pointer-events-none absolute inset-0"
						>
							{markers.map(({ milestone, col, row, labelBefore }, index) => (
								<GanttMarker
									key={milestone.id}
									col={col}
									row={row}
									labelBefore={labelBefore}
									label={milestone.name}
									detail={
										milestone.startDate === milestone.endDate
											? formatDueDate(milestone.startDate)
											: (formatDueRange(
													milestone.startDate,
													milestone.endDate,
												) ?? formatDueDate(milestone.startDate))
									}
									markClassName={getTrackerPalette(index).mark}
									removeLabel={`Remove milestone ${milestone.name}`}
									onRemove={
										onRemoveMilestone
											? () => onRemoveMilestone(milestone)
											: undefined
									}
								/>
							))}
						</ul>
					)}
					{onReschedule ? (
						<GanttDragArea
							onMove={(key, mode, days) => {
								const item = itemByKey(key);
								if (item) onReschedule(item, mode, days);
							}}
						>
							{rows}
						</GanttDragArea>
					) : (
						rows
					)}
					<GanttToday today={today} />
				</GanttTimeline>
			</GanttProvider>
		</div>
	);
}
