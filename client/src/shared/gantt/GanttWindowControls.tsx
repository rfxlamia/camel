import { ChevronLeft, ChevronRight } from "lucide-react";
import { type ReactNode, useState } from "react";
import { buttonGhostClass } from "../atomClasses";
import { formatDueDate, todayISODate } from "../boardViewUtils";
import { SegmentedControl } from "../SegmentedControl";
import { addDays, dayDiff, mondayOf, monthStart } from "./ganttDates";

const ZOOMS = [
	{ value: 14, label: "2 weeks" },
	{ value: 28, label: "4 weeks" },
];

const PROJECT_ZOOMS = [
	{ value: 7, label: "1 week" },
	...ZOOMS,
	{ value: 3, label: "3 months" },
	{ value: 6, label: "6 months" },
];

export function useGanttWindow(userId?: number) {
	const key = userId == null ? null : `camel:timeline-zoom:${userId}`;
	const [zoom, setZoom] = useState(() => {
		if (key) {
			try {
				const saved = Number(localStorage.getItem(key));
				if (PROJECT_ZOOMS.some((z) => z.value === saved)) return saved;
			} catch {
				/* Storage may be disabled. */
			}
		}
		return 14;
	});
	const today = todayISODate();
	const [anchor, setAnchor] = useState<{ date: string } | null>(null);
	// Each jump must refocus the viewport even when the requested day repeats.
	function jump(date: string) {
		setAnchor({ date });
	}
	const date = anchor?.date ?? today;
	const monthly = zoom === 3 || zoom === 6;
	const firstMonday = mondayOf(today);
	const windowStart = monthly
		? monthStart(date)
		: addDays(
				firstMonday,
				Math.floor(dayDiff(firstMonday, date) / zoom) * zoom,
			);
	const days = monthly
		? dayDiff(windowStart, monthStart(windowStart, zoom))
		: zoom;
	const windowEnd = addDays(windowStart, days - 1);
	function page(direction: number) {
		jump(
			monthly
				? monthStart(windowStart, direction * zoom)
				: addDays(windowStart, direction * days),
		);
	}
	function setDays(next: number) {
		setZoom(next);
		setAnchor(null);
		if (key) {
			try {
				localStorage.setItem(key, String(next));
			} catch {
				/* Keep the in-memory selection. */
			}
		}
	}
	return {
		zoom,
		days,
		today,
		windowStart,
		windowEnd,
		setDays,
		page,
		jump,
		anchor,
	};
}

export type GanttWindow = ReturnType<typeof useGanttWindow>;

/** Zoom, Previous / visible range / Next, and Today for a Gantt window. */
export function GanttWindowControls({
	controls,
	compact = false,
	range,
}: {
	controls: GanttWindow;
	compact?: boolean;
	range?: ReactNode;
}) {
	const { zoom, today, windowStart, windowEnd, setDays, page, jump } = controls;
	return (
		<div className="contents any-pointer-coarse:[&_button]:min-h-11 any-pointer-coarse:[&_button]:min-w-11">
			{!compact && (
				<SegmentedControl
					label="Zoom"
					options={ZOOMS}
					value={zoom}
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
					disabled={windowStart < "1000-01-01"}
					onClick={() => page(-1)}
				>
					<ChevronLeft aria-hidden className="size-4" />
				</button>
				<div
					aria-live="polite"
					className="text-center text-neutral-800 text-sm"
				>
					{range ?? (
						<p className="tabular-nums">
							{formatDueDate(windowStart)} to {formatDueDate(windowEnd)}
						</p>
					)}
					{today >= windowStart && today <= windowEnd && (
						<span className="sr-only">, today is {formatDueDate(today)}</span>
					)}
				</div>
				<button
					type="button"
					aria-label="Next"
					title="Next"
					className={`min-h-9 ${buttonGhostClass}`}
					disabled={windowEnd >= "9999-01-01"}
					onClick={() => page(1)}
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
					onClick={() => jump(today)}
				>
					Today
				</button>
			</div>
			{compact && (
				<select
					aria-label="Zoom"
					value={zoom}
					onChange={(e) => setDays(Number(e.target.value))}
					className="min-h-9 cursor-pointer rounded-md border-0 bg-transparent px-1 text-sm font-semibold text-muted hover:bg-subtle focus-visible:outline-2 focus-visible:outline-focus any-pointer-coarse:min-h-11"
				>
					{PROJECT_ZOOMS.map((z) => (
						<option key={z.value} value={z.value}>
							{z.label}
						</option>
					))}
				</select>
			)}
		</div>
	);
}
