// Adapted from Kibo UI Gantt (MIT), see NOTICE.md.
import type { ReactNode } from "react";
import { addDays, dayDiff, weekdayLabel } from "../trackerTimelineModel";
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

/** One header cell per day: weekday initial and day of month. */
export function GanttHeader({ today }: { today: string }) {
	const { windowStart, days } = useGantt();
	return (
		<div
			aria-hidden
			className="sticky top-0 z-20 grid border-neutral-200 border-b bg-white text-center text-neutral-500 text-xs"
			style={{
				height: "var(--gantt-header-height)",
				gridTemplateColumns: `repeat(${days}, var(--gantt-column-width))`,
			}}
		>
			{Array.from({ length: days }, (_, i) => {
				const day = addDays(windowStart, i);
				return (
					<span
						key={day}
						className={`flex flex-col items-center justify-end pb-2 ${
							day === today ? "font-semibold text-error-700" : ""
						}`}
					>
						<span>{weekdayLabel(day).slice(0, 1)}</span>
						<span className="tabular-nums">{Number(day.slice(8))}</span>
					</span>
				);
			})}
		</div>
	);
}

/** Vertical day lines behind the rows. */
export function GanttColumns() {
	const { days } = useGantt();
	return (
		<div
			aria-hidden
			className="pointer-events-none absolute inset-x-0 bottom-0 grid divide-x divide-neutral-100"
			style={{
				top: "var(--gantt-header-height)",
				gridTemplateColumns: `repeat(${days}, var(--gantt-column-width))`,
			}}
		>
			{Array.from({ length: days }, (_, i) => (
				<span key={i} />
			))}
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
		/>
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

/** A dated marker: a label at the top of a line through all rows. */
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
			className="pointer-events-none absolute top-0 bottom-0 z-20 flex w-0 flex-col items-center"
			style={{ left: `calc(var(--gantt-column-width) * ${col + 0.5})` }}
			title={`${label}, ${detail}`}
		>
			<span className="pointer-events-auto flex items-center gap-1 whitespace-nowrap rounded-b-md bg-warning-100 px-2 py-0.5 text-neutral-800 text-xs">
				{label}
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
			<span aria-hidden className="w-px flex-1 bg-warning-500" />
		</li>
	);
}
