// Adapted from Kibo UI Gantt (MIT), see NOTICE.md.
import type { ReactNode } from "react";
import { formatDueRange } from "../../../shared/boardViewUtils";
import {
	addDays,
	dayDiff,
	isWeekend,
	weekdayLabel,
	weekSpans,
} from "../trackerTimelineModel";
import { useGantt } from "./GanttContext";

/** The right column: header, day columns and rows, with overlays on top. */
export function GanttTimeline({ children }: { children: ReactNode }) {
	const { days } = useGantt();
	return (
		<div
			className="relative min-h-full"
			style={{ width: `calc(var(--gantt-column-width) * ${days})` }}
		>
			{children}
		</div>
	);
}

/** Week ranges above one cell per day (weekday initial and day of month). */
export function GanttHeader({ today }: { today: string }) {
	const { windowStart, days } = useGantt();
	const columns = {
		gridTemplateColumns: `repeat(${days}, var(--gantt-column-width))`,
	};
	return (
		<div
			aria-hidden
			className="sticky top-0 z-20 flex flex-col border-neutral-200 border-b bg-white text-center text-neutral-600 text-xs"
			style={{ height: "var(--gantt-header-height)" }}
		>
			<div className="grid h-5 border-neutral-100 border-b" style={columns}>
				{weekSpans(windowStart, days).map((week) => {
					const label = formatDueRange(week.start, week.end) ?? "";
					return (
						<span
							key={week.start}
							data-testid="gantt-week"
							title={label}
							className="truncate whitespace-nowrap border-neutral-100 border-l px-2 pt-0.5 text-left font-medium text-neutral-700"
							style={{ gridColumn: `${week.startCol + 1} / span ${week.span}` }}
						>
							{label}
						</span>
					);
				})}
			</div>
			<div className="grid flex-1" style={columns}>
				{Array.from({ length: days }, (_, i) => {
					const day = addDays(windowStart, i);
					const weekend = isWeekend(day);
					return (
						<span
							key={day}
							data-testid="gantt-day"
							data-weekend={weekend || undefined}
							className={`flex flex-col items-center justify-end pb-0.5 ${
								day === today
									? "font-semibold text-error-700"
									: weekend
										? "bg-neutral-50"
										: ""
							}`}
						>
							<span>{weekdayLabel(day).slice(0, 1)}</span>
							<span className="font-medium tabular-nums">
								{Number(day.slice(8))}
							</span>
						</span>
					);
				})}
			</div>
		</div>
	);
}

/** Vertical day lines behind the rows; weekend columns are shaded. */
export function GanttColumns() {
	const { windowStart, days } = useGantt();
	return (
		<div
			aria-hidden
			className="pointer-events-none absolute inset-x-0 bottom-0 grid divide-x divide-neutral-100"
			style={{
				top: "var(--gantt-header-height)",
				gridTemplateColumns: `repeat(${days}, var(--gantt-column-width))`,
			}}
		>
			{Array.from({ length: days }, (_, i) => {
				const weekend = isWeekend(addDays(windowStart, i));
				return (
					<span
						key={i}
						data-testid="gantt-column"
						data-weekend={weekend || undefined}
						className={weekend ? "bg-neutral-50" : undefined}
					/>
				);
			})}
		</div>
	);
}

/** Column of `date` inside the window, or null when it is outside. */
function columnOf(windowStart: string, days: number, date: string) {
	const col = dayDiff(windowStart, date);
	return col >= 0 && col < days ? col : null;
}

/** One continuous line through the middle of today's column. */
export function GanttToday({ today }: { today: string }) {
	const { windowStart, days } = useGantt();
	const col = columnOf(windowStart, days, today);
	if (col === null) return null;
	return (
		<div
			aria-hidden
			data-testid="timeline-today"
			className="pointer-events-none absolute top-0 bottom-0 z-20 w-px bg-error-500"
			style={{ left: `calc(var(--gantt-column-width) * ${col + 0.5})` }}
		>
			<span
				className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-error-500 px-2 py-0.5 font-medium text-white text-xs"
				style={{ top: "calc(var(--gantt-header-height) + 2px)" }}
			>
				Today
			</span>
		</div>
	);
}

export interface GanttMarkerProps {
	date: string;
	label: string;
	/** Text after the label for screen readers and the tooltip. */
	detail: string;
	onRemove?: () => void;
	removeLabel?: string;
}

/** A milestone: a diamond and its name under the header, then a dashed line through all rows. */
export function GanttMarker({
	date,
	label,
	detail,
	onRemove,
	removeLabel,
}: GanttMarkerProps) {
	const { windowStart, days } = useGantt();
	const col = columnOf(windowStart, days, date);
	if (col === null) return null;
	return (
		<li
			className="pointer-events-none absolute bottom-0 z-20 flex w-0 flex-col items-center"
			style={{
				left: `calc(var(--gantt-column-width) * ${col + 0.5})`,
				// Below the header and the Today label, in the band above the rows.
				top: "calc(var(--gantt-header-height) + 24px)",
			}}
			title={`${label}, ${detail}`}
		>
			<span className="pointer-events-auto flex items-center gap-1.5 whitespace-nowrap rounded-md bg-warning-100 px-2 py-0.5 text-neutral-800 text-xs">
				<span
					aria-hidden
					data-testid="gantt-milestone-diamond"
					className="size-2.5 shrink-0 rotate-45 rounded-[2px] bg-warning-500"
				/>
				<span>{label}</span>
				<span className="sr-only">, {detail}</span>
				{onRemove && (
					<button
						type="button"
						aria-label={removeLabel}
						className="rounded px-1 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800"
						onClick={onRemove}
					>
						×
					</button>
				)}
			</span>
			<span
				aria-hidden
				data-testid="gantt-milestone-line"
				className="w-0 flex-1 border-warning-500 border-l border-dashed"
			/>
		</li>
	);
}
