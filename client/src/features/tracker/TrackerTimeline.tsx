import { useId } from "react";
import { formatDueDate } from "../../shared/boardViewUtils";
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
import { TrackerPhaseAside } from "./TrackerPhaseAside";
import { TrackerRoadmapItem } from "./TrackerRoadmapItem";
import { TrackerTimelineRow } from "./TrackerTimelineRow";
import "./trackerRoadmap.css";
import type { DateSpan, DragMode } from "../../shared/gantt/ganttDates";
import { placeConnectors } from "./trackerConnectors";
import {
	conflictTextBySuccessor,
	findConflicts,
} from "./trackerDependencyConflicts";
import { phaseDatesIncomplete, taskRisks } from "./trackerPhaseRisk";
import { phaseSchedule } from "./trackerPhaseSchedule";
import {
	buildTimeline,
	layoutMarkerLabels,
	placePhaseMarkers,
} from "./trackerTimelineModel";
import type {
	TrackerDependency,
	TrackerProject,
	WorkItem,
} from "./trackerTypes";

interface TrackerTimelineProps {
	project: TrackerProject;
	itemsByPhase: Map<number | null, WorkItem[]>;
	/** Every task when a filter hides some, for progress and conflicts. */
	allItemsByPhase?: Map<number | null, WorkItem[]>;
	/** First day shown (`YYYY-MM-DD`). */
	focusDate?: string | { date: string };
	windowStart: string;
	/** Days shown: 14 or 28. */
	days: number;
	/** Today (`YYYY-MM-DD`); a line marks it when it is in the window. */
	today: string;
	/** The project's finish-to-start links, drawn as connectors. */
	links?: TrackerDependency[];
	/** Opens an item's detail from its bar or title. */
	onOpenItem?: (item: WorkItem) => void;
	onSchedule?: (item: WorkItem, dates: DateSpan) => void;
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
	focusDate,
	windowStart,
	days,
	today,
	links = [],
	onOpenItem,
	onSchedule,
	onReschedule,
}: TrackerTimelineProps) {
	const hasPhases = project.phases.length > 0;
	const idBase = useId();
	const timeline = buildTimeline(project, itemsByPhase, windowStart, days);
	const { markers, rowCount } = layoutMarkerLabels(
		placePhaseMarkers(project.phases, windowStart, days),
		days,
	);
	const groups = timeline.groups.map((g) => {
		const phase = project.phases.find((p) => p.id === g.phaseId);
		const allOfPhase = allItemsByPhase.get(g.phaseId) ?? [];
		return {
			...g,
			labelId: `${idBase}-phase-${g.key}`,
			palette: getTrackerPalette(g.phaseId),
			all: [...g.rows, ...g.unscheduled],
			rollup: rollup(allOfPhase),
			phase,
			schedule: phase ? phaseSchedule(phase, allOfPhase, today) : null,
			datesIncomplete: phase ? phaseDatesIncomplete(phase) : null,
		};
	});
	// All items, not only those with a row or a bar here.
	const conflicts = findConflicts([...allItemsByPhase.values()].flat(), links);
	const conflictTexts = conflictTextBySuccessor(conflicts);
	const itemsById = new Map(
		[...allItemsByPhase.values()].flat().map((item) => [item.id, item]),
	);
	const risksOf = (item: WorkItem, phaseId: number | null) =>
		taskRisks(
			item,
			project.phases.find((phase) => phase.id === phaseId),
			itemsById,
			links,
			conflictTexts.has(item.id),
		);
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
					band={
						<TrackerPhaseAside
							phase={g.phase}
							schedule={g.schedule}
							datesIncomplete={g.datesIncomplete}
							rollup={g.rollup}
							progress={false}
							testIdPrefix="phase-band"
						/>
					}
				>
					{g.all.map((row) => (
						<TrackerTimelineRow
							key={
								row.dates
									? row.item.key
									: `${row.item.key}:${windowStart}:${days}`
							}
							onPick={
								onSchedule ? (dates) => onSchedule(row.item, dates) : undefined
							}
							row={row}
							conflict={conflictTexts.get(row.item.id)}
							risks={risksOf(row.item, g.phaseId)}
							palette={
								row.item.epicId == null
									? g.palette
									: getTrackerPalette(row.item.epicId)
							}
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
		<div className="project-timeline px-2 pb-8 md:px-3">
			<GanttProvider
				focusDate={focusDate}
				windowStart={windowStart}
				days={days}
				resizableSidebar
				flatGroups={!hasPhases}
				milestoneRows={hasPhases ? Math.max(1, rowCount) : 0}
			>
				<GanttSidebar
					showMilestones={hasPhases}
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
							aside={
								<TrackerPhaseAside
									phase={g.phase}
									schedule={g.schedule}
									datesIncomplete={g.datesIncomplete}
									rollup={g.rollup}
								/>
							}
						>
							{g.all.map((row) => (
								<TrackerRoadmapItem
									key={row.item.key}
									row={row}
									conflict={conflictTexts.get(row.item.id)}
									risks={risksOf(row.item, g.phaseId)}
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
					{hasPhases && <div aria-hidden className={ganttMilestoneLaneClass} />}
					{rowCount > 0 && (
						<ul
							aria-label="Phases"
							className="pointer-events-none absolute inset-0"
						>
							{markers.map(({ phase, col, row, labelBefore }) => (
								<GanttMarker
									key={phase.id}
									col={col}
									row={row}
									labelBefore={labelBefore}
									label={phase.name}
									detail={formatDueDate(phase.startDate as string)}
									markClassName={getTrackerPalette(phase.id).mark}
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
					<GanttToday today={today} accent />
				</GanttTimeline>
			</GanttProvider>
			<TrackerConnectorList connectors={connectors} />
		</div>
	);
}
