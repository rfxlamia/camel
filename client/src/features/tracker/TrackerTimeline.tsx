import { useId } from "react";
import { formatDueDate, formatDueRange } from "../../shared/boardViewUtils";
import {
	GanttColumns,
	GanttConnectors,
	GanttDragArea,
	GanttFeatureList,
	GanttFeatureListGroup,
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
import { rollup } from "../../shared/trackerRollup";
import { TrackerConnectorList } from "./TrackerConnectorList";
import { TrackerProgressChip } from "./TrackerProgressBar";
import { TrackerRoadmapItem } from "./TrackerRoadmapItem";
import { TrackerTimelineRow } from "./TrackerTimelineRow";
import "./trackerRoadmap.css";
import type { DragMode } from "../../shared/gantt/ganttDates";
import { placeConnectors } from "./trackerConnectors";
import {
	conflictTextBySuccessor,
	findConflicts,
} from "./trackerDependencyConflicts";
import {
	buildTimeline,
	layoutMilestoneLabels,
	placeMilestones,
} from "./trackerTimelineModel";
import type {
	TrackerDependency,
	TrackerMilestone,
	TrackerProject,
	WorkItem,
} from "./trackerTypes";

interface TrackerTimelineProps {
	project: TrackerProject;
	itemsByPhase: Map<number | null, WorkItem[]>;
	/** Every task when a filter hides some, for progress and conflicts. */
	allItemsByPhase?: Map<number | null, WorkItem[]>;
	/** First day shown (`YYYY-MM-DD`). */
	windowStart: string;
	/** Days shown: 14 or 28. */
	days: number;
	/** Today (`YYYY-MM-DD`); a line marks it when it is in the window. */
	today: string;
	milestones?: TrackerMilestone[];
	/** The project's finish-to-start links, drawn as connectors. */
	links?: TrackerDependency[];
	onRemoveMilestone?: (milestone: TrackerMilestone) => void;
	/** Opens an item's detail from its bar or title. */
	onOpenItem?: (item: WorkItem) => void;
	/** Saves a dragged bar; `days` is whole days moved. */
	onReschedule?: (item: WorkItem, mode: DragMode, days: number) => void;
}

/**
 * Project timeline on a vendored Kibo gantt: phase groups (phase order, then
 * No phase) in the sidebar, each item's bar on the day grid beside it.
 */
export function TrackerTimeline({
	project,
	itemsByPhase,
	allItemsByPhase = itemsByPhase,
	windowStart,
	days,
	today,
	milestones = [],
	links = [],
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
		rollup: rollup(allItemsByPhase.get(g.phaseId) ?? []),
	}));
	// All items, not only those with a row or a bar here.
	const conflicts = findConflicts([...allItemsByPhase.values()].flat(), links);
	const conflictTexts = conflictTextBySuccessor(conflicts);
	const connectors = placeConnectors(
		groups.map((g) => g.all),
		links,
		conflicts,
	);
	const open = onOpenItem && ((item: WorkItem) => () => onOpenItem(item));
	const rows = (
		<GanttFeatureList>
			<GanttConnectors connectors={connectors} />
			{groups.map((g) => (
				<GanttFeatureListGroup
					key={g.key}
					labelId={g.labelId}
					bandClassName={g.palette.surface}
				>
					{g.all.map((row) => (
						<TrackerTimelineRow
							key={row.item.key}
							row={row}
							conflict={conflictTexts.get(row.item.id)}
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
									conflict={conflictTexts.get(row.item.id)}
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
			<TrackerConnectorList connectors={connectors} />
		</div>
	);
}
