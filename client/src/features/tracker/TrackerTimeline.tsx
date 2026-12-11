import { useId } from "react";
import { formatDueDate } from "../../shared/boardViewUtils";
import { getTrackerPalette } from "../../shared/trackerPalette";
import {
	GanttColumns,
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
function ItemRow({ row, palette }: { row: TimelineRow; palette: Palette }) {
	const { bar } = row;
	if (!row.dates || !bar) {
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
				startCol={bar.startCol}
				span={bar.span}
				label={barLabel(row)}
				className={`outline outline-1 -outline-offset-1 outline-current ${palette.surface} ${palette.ink} ${
					bar.clippedStart ? "rounded-l-none" : "rounded-l-full"
				} ${bar.clippedEnd ? "rounded-r-none" : "rounded-r-full"}`}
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
									<p className="truncate font-medium text-neutral-900 text-sm">
										{row.item.title}
									</p>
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
					<GanttFeatureList>
						{groups.map((g) => (
							<GanttFeatureListGroup key={g.key} labelId={g.labelId}>
								{g.all.map((row) => (
									<ItemRow key={row.item.key} row={row} palette={g.palette} />
								))}
							</GanttFeatureListGroup>
						))}
					</GanttFeatureList>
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
