// Adapted from Kibo UI Gantt (MIT), see NOTICE.md.
import type { ReactNode } from "react";
import { formatDueDate, formatDueRange } from "../boardViewUtils";
import { useGantt } from "./GanttContext";
import {
	addDays,
	dayDiff,
	isWeekend,
	MILESTONE_LABEL_DAYS,
	monthStart,
	weekdayLabel,
	weekSpans,
} from "./ganttDates";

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
	if (days > 28)
		return <WeeklyHeader start={windowStart} days={days} today={today} />;
	const columns = {
		gridTemplateColumns: `repeat(${days}, var(--gantt-column-width))`,
	};
	return (
		<div
			aria-hidden
			className="gantt-header sticky top-0 z-20 flex flex-col border-neutral-200 border-b bg-white text-center text-neutral-600 text-xs"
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
					const isToday = day === today;
					return (
						<span
							key={day}
							data-testid="gantt-day"
							data-weekend={weekend || undefined}
							title={isToday ? "Today" : undefined}
							className={`flex flex-col items-center justify-end pb-0.5 ${
								isToday
									? "bg-ink font-semibold text-white"
									: weekend
										? "bg-neutral-50"
										: ""
							}`}
						>
							{/* The header is aria-hidden: the sr-only label keeps textContent and
							    tests stable; the Today line and toolbar announce today. */}
							<span className="leading-4">
								{weekdayLabel(day).slice(0, 1)}
								{isToday && <span className="sr-only">Today</span>}
							</span>
							<span className="font-medium leading-4 tabular-nums">
								{Number(day.slice(8))}
							</span>
						</span>
					);
				})}
			</div>
		</div>
	);
}

function WeeklyHeader({
	start,
	days,
	today,
}: {
	start: string;
	days: number;
	today: string;
}) {
	const columns = {
		gridTemplateColumns: `repeat(${days}, var(--gantt-column-width))`,
	};
	const months = [];
	for (let col = 0; col < days; ) {
		const date = addDays(start, col);
		const span = Math.min(days - col, dayDiff(date, monthStart(date, 1)));
		months.push(
			<span
				key={date}
				data-testid="gantt-month"
				className="truncate border-l border-neutral-100 px-2 text-left font-medium"
				style={{ gridColumn: `span ${span}` }}
			>
				{formatDueDate(date).split(" ")[0]} {date.slice(0, 4)}
			</span>,
		);
		col += span;
	}
	return (
		<div
			aria-hidden
			className="gantt-header sticky top-0 z-20 flex flex-col border-b border-neutral-200 bg-white text-center text-xs text-neutral-600"
			style={{ height: "var(--gantt-header-height)" }}
		>
			<div className="grid h-5 border-b border-neutral-100" style={columns}>
				{months}
			</div>
			<div className="grid flex-1" style={columns}>
				{weekSpans(start, days).map((w) => (
					<span
						key={w.start}
						data-testid="gantt-week"
						title={formatDueRange(w.start, w.end) ?? ""}
						style={{ gridColumn: `span ${w.span}` }}
						className={`flex items-center justify-center overflow-hidden whitespace-nowrap border-l border-neutral-100 ${today >= w.start && today <= w.end ? "bg-subtle font-semibold" : ""}`}
					>
						{w.span < 5 ? Number(w.start.slice(8)) : formatDueDate(w.start)}
					</span>
				))}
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
			{days > 28
				? weekSpans(windowStart, days).map((w) => (
						<span
							key={w.start}
							data-testid="gantt-column"
							style={{ gridColumn: `span ${w.span}` }}
						/>
					))
				: Array.from({ length: days }, (_, i) => {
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
export function GanttToday({
	today,
	accent = false,
}: {
	today: string;
	accent?: boolean;
}) {
	const { windowStart, days } = useGantt();
	const col = columnOf(windowStart, days, today);
	if (col === null) return null;
	return (
		<div
			aria-hidden
			data-testid="timeline-today"
			className={`pointer-events-none absolute bottom-0 z-[5] -translate-x-1/2 ${accent ? "w-px bg-primary-500" : "w-0.5 bg-ink"}`}
			style={{
				left: `calc(var(--gantt-column-width) * ${col + 0.5})`,
				top: "var(--gantt-header-height)",
			}}
		/>
	);
}

export interface GanttMarkerProps {
	col: number;
	row: number;
	labelBefore: boolean;
	label: string;
	/** Text after the label for screen readers and the tooltip. */
	detail: string;
	/** Border and fill classes for the diamond and its dashed line. */
	markClassName?: string;
	onRemove?: () => void;
	removeLabel?: string;
}

/** The label sits beside its date marker; the dashed line extends through the task rows. */
export function GanttMarker({
	col,
	row,
	labelBefore,
	label,
	detail,
	markClassName = "border-warning-500 bg-warning-100",
	onRemove,
	removeLabel,
}: GanttMarkerProps) {
	return (
		<li
			className="absolute bottom-0 w-0"
			style={{
				left: `calc(var(--gantt-column-width) * ${col + 0.5})`,
				top: `calc(var(--gantt-header-height) + var(--gantt-milestone-row-height) * ${row})`,
			}}
			title={`${label}, ${detail}`}
		>
			<span
				aria-hidden
				data-testid="gantt-milestone-diamond"
				className={`absolute top-[calc(var(--gantt-milestone-row-height)/2)] z-20 size-3 -translate-1/2 rotate-45 rounded-[3px] border shadow-[inset_0_1px_0_rgb(255_255_255/0.8)] ${markClassName}`}
			/>
			<span
				className={`pointer-events-auto absolute z-20 flex h-(--gantt-milestone-row-height) w-max items-center gap-1 whitespace-nowrap text-neutral-800 text-xs ${labelBefore ? "right-2" : "left-2"}`}
				style={{
					maxWidth: `min(9rem, calc(var(--gantt-column-width) * ${MILESTONE_LABEL_DAYS} - 0.75rem))`,
				}}
			>
				<span className="min-w-0 truncate font-medium">{label}</span>
				<span className="sr-only">, {detail}</span>
				{onRemove && (
					<button
						type="button"
						aria-label={removeLabel}
						className="grid size-6 shrink-0 place-items-center rounded text-neutral-600 hover:bg-neutral-100 hover:text-neutral-800 focus-visible:outline-2 focus-visible:outline-primary-600"
						onClick={onRemove}
					>
						×
					</button>
				)}
			</span>
			<span
				aria-hidden
				data-testid="gantt-milestone-line"
				className={`absolute top-[calc(var(--gantt-milestone-row-height)/2)] bottom-0 z-[6] border-l border-dashed ${markClassName}`}
			/>
		</li>
	);
}
