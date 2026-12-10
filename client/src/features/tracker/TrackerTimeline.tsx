import { formatDueDate } from "../../shared/boardViewUtils";
import { getTrackerPalette } from "../../shared/trackerPalette";
import { TrackerProgressChip } from "./TrackerProgressBar";
import { TrackerTimelineMilestones } from "./TrackerTimelineMilestones";
import { TrackerTimelineRow } from "./TrackerTimelineRow";
import { buildTimeline, weekdayLabel } from "./trackerTimelineModel";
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

/**
 * Project timeline: one section per phase (phase order, then No phase) with
 * each item's bar on a day grid. Undated items are listed as unscheduled.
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
	const timeline = buildTimeline(project, itemsByPhase, windowStart, days);
	const last = timeline.days[timeline.days.length - 1];
	const todayIndex = timeline.days.indexOf(today);
	const todayCol = todayIndex >= 0 ? todayIndex : null;
	const gridColumns = {
		gridTemplateColumns: `repeat(${days}, minmax(0, 1fr))`,
	};

	return (
		<div className="px-4 pb-8 md:px-6">
			<div className="mb-2 text-neutral-600 text-sm">
				<p>
					{formatDueDate(windowStart)} to {formatDueDate(last)}
				</p>
				{todayCol !== null && (
					<span className="sr-only">, today is {formatDueDate(today)}</span>
				)}
			</div>
			<div
				aria-hidden
				className="grid grid-cols-[minmax(10rem,14rem)_1fr] gap-3 border-neutral-200 border-b pb-1"
			>
				<span />
				<div
					className="grid text-center text-neutral-500 text-xs"
					style={gridColumns}
				>
					{timeline.days.map((day) => (
						<span
							key={day}
							className={
								day === today ? "rounded-md bg-error-100 text-error-700" : ""
							}
						>
							{weekdayLabel(day).slice(0, 1)}
							<br />
							{Number(day.slice(8))}
						</span>
					))}
				</div>
			</div>
			<TrackerTimelineMilestones
				milestones={milestones}
				windowStart={windowStart}
				days={days}
				onRemove={onRemoveMilestone}
			/>

			{timeline.groups.map((g) => {
				const palette = getTrackerPalette(g.phaseId);
				return (
					<section
						key={g.key}
						aria-label={g.name}
						className="border-neutral-200 border-b py-3"
					>
						<div
							className={`flex min-w-0 flex-wrap items-center gap-2 rounded-md px-3 py-1.5 ${palette.surface}`}
						>
							<span
								aria-hidden
								className={`size-2 shrink-0 rounded-full bg-current ${palette.ink}`}
							/>
							<h3 className="min-w-0 wrap-anywhere font-bold text-ink text-sm">
								{g.name}
							</h3>
							<TrackerProgressChip rollup={g.rollup} />
						</div>
						{g.rows.length > 0 && (
							<ul className="mt-1">
								{g.rows.map((row) => (
									<TrackerTimelineRow
										key={row.item.key}
										row={row}
										palette={palette}
										days={days}
										todayCol={todayCol}
									/>
								))}
							</ul>
						)}
						{g.unscheduled.length > 0 && (
							<>
								<p className="mt-2 text-neutral-500 text-xs">Unscheduled</p>
								<ul aria-label="Unscheduled" className="text-sm">
									{g.unscheduled.map((row) => (
										<li key={row.item.key} className="text-neutral-700">
											{row.item.title}
											<span className="text-neutral-500">
												{" "}
												· {row.assignee}
											</span>
										</li>
									))}
								</ul>
							</>
						)}
					</section>
				);
			})}
		</div>
	);
}
