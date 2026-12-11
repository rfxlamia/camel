import { useId } from "react";
import { formatDueDate } from "../../shared/boardViewUtils";
import { getTrackerPalette } from "../../shared/trackerPalette";
import {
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
	GanttSidebarItem,
	GanttTimeline,
	GanttToday,
} from "./gantt";
import { TrackerGanttBarContent } from "./TrackerGanttBarContent";
import { TrackerProgressChip } from "./TrackerProgressBar";
import type { DragMode } from "./timelineReschedule";
import {
	addDays,
	buildTimeline,
	dayDiff,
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
				className={`outline outline-1 -outline-offset-1 outline-current ${palette.surface} ${palette.ink}`}
			>
				<TrackerGanttBarContent row={row} />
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
	const last = addDays(windowStart, days - 1);
	const todayCol = dayDiff(windowStart, today);
	const todayInView = todayCol >= 0 && todayCol < days;
	const placed = placeMilestones(milestones, windowStart, days);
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
				<GanttFeatureListGroup key={g.key} labelId={g.labelId}>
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
			<div className="mb-2 text-neutral-600 text-sm">
				<p>
					{formatDueDate(windowStart)} to {formatDueDate(last)}
				</p>
				{todayInView && (
					<span className="sr-only">, today is {formatDueDate(today)}</span>
				)}
			</div>
			<GanttProvider windowStart={windowStart} days={days}>
				<GanttSidebar>
					{groups.map((g) => (
						<GanttSidebarGroup
							key={g.key}
							labelId={g.labelId}
							name={g.name}
							count={g.all.length}
							dotClassName={g.palette.dot}
							aside={<TrackerProgressChip rollup={g.rollup} />}
						>
							{g.all.map((row) => (
								<GanttSidebarItem key={row.item.key}>
									{open ? (
										<button
											type="button"
											onClick={open(row.item)}
											className="w-fit max-w-full cursor-pointer truncate text-left font-medium text-neutral-900 text-sm hover:underline focus-visible:outline-2 focus-visible:outline-primary-600"
										>
											{row.item.title}
										</button>
									) : (
										<p className="truncate font-medium text-neutral-900 text-sm">
											{row.item.title}
										</p>
									)}
									<p className="truncate text-neutral-500 text-xs">
										<span>{row.assignee}</span>
										<span aria-hidden> · {row.percent}%</span>
									</p>
								</GanttSidebarItem>
							))}
						</GanttSidebarGroup>
					))}
				</GanttSidebar>
				<GanttTimeline>
					<GanttHeader today={today} />
					<GanttColumns />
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
					{placed.length > 0 && (
						<ul
							aria-label="Milestones"
							className="pointer-events-none absolute inset-0"
						>
							{placed.map(({ milestone }) => (
								<GanttMarker
									key={milestone.id}
									date={milestone.date}
									label={milestone.name}
									detail={formatDueDate(milestone.date)}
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
					<GanttToday today={today} />
				</GanttTimeline>
			</GanttProvider>
		</div>
	);
}
