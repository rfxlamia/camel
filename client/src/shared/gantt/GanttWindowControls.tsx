import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { buttonGhostClass } from "../atomClasses";
import { formatDueDate, todayISODate } from "../boardViewUtils";
import { SegmentedControl } from "../SegmentedControl";
import { addDays, mondayOf } from "./ganttDates";

const ZOOMS = [
	{ value: 14, label: "2 weeks" },
	{ value: 28, label: "4 weeks" },
];

/**
 * The window a Gantt shows. It starts on this week's Monday; Previous / Next
 * move by the window's length and Today (or a zoom change) returns to the
 * current week.
 */
export function useGanttWindow() {
	const [days, setZoom] = useState(14);
	const [offset, setOffset] = useState(0);
	const today = todayISODate();
	const firstMonday = mondayOf(today);
	const windowStart = addDays(firstMonday, offset * days);
	const windowEnd = addDays(windowStart, days - 1);
	const setDays = (next: number) => {
		setZoom(next);
		setOffset(0);
	};
	return {
		days,
		offset,
		today,
		firstMonday,
		windowStart,
		windowEnd,
		setDays,
		setOffset,
	};
}

export type GanttWindow = ReturnType<typeof useGanttWindow>;

/** Zoom, Previous / visible range / Next, and Today for a Gantt window. */
export function GanttWindowControls({
	controls,
	compact = false,
}: {
	controls: GanttWindow;
	compact?: boolean;
}) {
	const { days, today, windowStart, windowEnd, setDays, setOffset } = controls;
	return (
		<div className="contents any-pointer-coarse:[&_button]:min-h-11 any-pointer-coarse:[&_button]:min-w-11">
			{!compact && (
				<SegmentedControl
					label="Zoom"
					options={ZOOMS}
					value={days}
					onChange={setDays}
				/>
			)}
			<div
				role="group"
				aria-label="Calendar navigation"
				className="flex flex-wrap items-center gap-0.5"
			>
				<button
					type="button"
					aria-label="Previous"
					title="Previous"
					className={`min-h-9 ${buttonGhostClass}`}
					onClick={() => setOffset((o) => o - 1)}
				>
					<ChevronLeft aria-hidden className="size-4" />
				</button>
				<div
					aria-live="polite"
					className="text-center text-neutral-800 text-sm"
				>
					<p className="tabular-nums">
						{formatDueDate(windowStart)} to {formatDueDate(windowEnd)}
					</p>
					{today >= windowStart && today <= windowEnd && (
						<span className="sr-only">, today is {formatDueDate(today)}</span>
					)}
				</div>
				<button
					type="button"
					aria-label="Next"
					title="Next"
					className={`min-h-9 ${buttonGhostClass}`}
					onClick={() => setOffset((o) => o + 1)}
				>
					<ChevronRight aria-hidden className="size-4" />
				</button>
				<button
					type="button"
					className={
						compact
							? "min-h-9 rounded-md px-2 text-sm font-semibold text-muted hover:bg-subtle focus-visible:outline-2 focus-visible:outline-focus"
							: "inline-flex min-h-9 shrink-0 items-center rounded-full bg-ink px-3 text-sm font-semibold text-white shadow-sm hover:bg-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
					}
					onClick={() => setOffset(0)}
				>
					Today
				</button>
			</div>
			{compact && (
				<select
					aria-label="Zoom"
					value={days}
					onChange={(e) => setDays(Number(e.target.value))}
					className="min-h-9 cursor-pointer rounded-md border-0 bg-transparent px-1 text-sm font-semibold text-muted hover:bg-subtle focus-visible:outline-2 focus-visible:outline-focus any-pointer-coarse:min-h-11"
				>
					{ZOOMS.map((z) => (
						<option key={z.value} value={z.value}>
							{z.label}
						</option>
					))}
				</select>
			)}
		</div>
	);
}
