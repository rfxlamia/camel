import { formatDueDate } from "../../shared/boardViewUtils";
import { TrackerProgressChip } from "./TrackerProgressBar";
import { TrackerTimelineRow } from "./TrackerTimelineRow";
import { buildTimeline, weekdayLabel } from "./trackerTimelineModel";
import type { TrackerProject, WorkItem } from "./trackerTypes";

interface TrackerTimelineProps {
	project: TrackerProject;
	itemsByPhase: Map<number | null, WorkItem[]>;
	/** First day shown (`YYYY-MM-DD`). */
	windowStart: string;
	/** Days shown: 14 or 28. */
	days: number;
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
}: TrackerTimelineProps) {
	const timeline = buildTimeline(project, itemsByPhase, windowStart, days);
	const last = timeline.days[timeline.days.length - 1];
	const gridColumns = {
		gridTemplateColumns: `repeat(${days}, minmax(0, 1fr))`,
	};

	return (
		<div className="px-4 pb-8 md:px-6">
			<p className="mb-2 text-neutral-600 text-sm">
				{formatDueDate(windowStart)} to {formatDueDate(last)}
			</p>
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
						<span key={day}>
							{weekdayLabel(day).slice(0, 1)}
							<br />
							{Number(day.slice(8))}
						</span>
					))}
				</div>
			</div>

			{timeline.groups.map((g) => (
				<section
					key={g.key}
					aria-label={g.name}
					className="border-neutral-200 border-b py-3"
				>
					<div className="flex items-center gap-2">
						<h3 className="font-semibold text-neutral-900 text-sm">{g.name}</h3>
						<TrackerProgressChip rollup={g.rollup} />
					</div>
					{g.rows.length > 0 && (
						<ul className="mt-1">
							{g.rows.map((row) => (
								<TrackerTimelineRow key={row.item.key} row={row} days={days} />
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
										<span className="text-neutral-500"> · {row.assignee}</span>
									</li>
								))}
							</ul>
						</>
					)}
				</section>
			))}
		</div>
	);
}
