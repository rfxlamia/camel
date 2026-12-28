// Adapted from Kibo UI Gantt (MIT), see NOTICE.md.
import {
	type CSSProperties,
	createContext,
	type ReactNode,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";

import { dayDiff } from "./ganttDates";
export interface GanttContextValue {
	/** First day shown (`YYYY-MM-DD`). */
	windowStart: string;
	/** Days shown. */
	days: number;
	/** Width of one day column in pixels. */
	columnWidth: number;
	sidebarWidth: number;
	rowHeight: number;
	headerHeight: number;
}

const FALLBACK_SIDEBAR_WIDTH = 224;
const ROW_HEIGHT = 44;
const PHASE_HEIGHT = 32;
const MILESTONE_ROW_HEIGHT = 32;
const HEADER_HEIGHT = 56;
const MIN_COLUMN_WIDTH = 32;
/** Used until the container is measured (and in tests, which have no layout). */
const FALLBACK_COLUMN_WIDTH = 48;

const GanttContext = createContext<GanttContextValue>({
	windowStart: "1970-01-01",
	days: 14,
	columnWidth: FALLBACK_COLUMN_WIDTH,
	sidebarWidth: FALLBACK_SIDEBAR_WIDTH,
	rowHeight: ROW_HEIGHT,
	headerHeight: HEADER_HEIGHT,
});

export function useGantt(): GanttContextValue {
	return useContext(GanttContext);
}

export const ganttPhaseClass =
	"h-(--gantt-phase-height) border-neutral-100 border-t";
export const ganttMilestoneLaneClass =
	"h-(--gantt-milestones-height) border-neutral-200 border-b";

function sidebarWidthFor(containerWidth: number): number {
	if (containerWidth <= 0) return FALLBACK_SIDEBAR_WIDTH;
	return Math.min(248, Math.max(160, Math.round(containerWidth * 0.21)));
}

/** The day columns share the width left of the sidebar, never below a minimum. */
export function columnWidthFor(
	containerWidth: number,
	days: number,
	sidebarWidth = sidebarWidthFor(containerWidth),
): number {
	if (containerWidth <= 0) return FALLBACK_COLUMN_WIDTH;
	return Math.max(
		days > 28 ? 12 : MIN_COLUMN_WIDTH,
		Math.floor((containerWidth - sidebarWidth) / days),
	);
}

export interface GanttProviderProps {
	focusDate?: string | { date: string };
	windowStart: string;
	days: number;
	milestoneRows?: number;
	children: ReactNode;
	className?: string;
}

/**
 * Holds the window and sizes, and exposes them as Kibo's CSS variables. The
 * sidebar and the timeline sit side by side in one scroll container.
 */
export function GanttProvider({
	focusDate,
	windowStart,
	days,
	milestoneRows = 0,
	children,
	className = "",
}: GanttProviderProps) {
	const ref = useRef<HTMLDivElement>(null);
	const [containerWidth, setContainerWidth] = useState(0);

	useEffect(() => {
		const el = ref.current;
		if (!el || typeof ResizeObserver === "undefined") return;
		const observer = new ResizeObserver(([entry]) => {
			setContainerWidth(entry.contentRect.width);
		});
		observer.observe(el);
		return () => observer.disconnect();
	}, []);

	const value = useMemo<GanttContextValue>(() => {
		const sidebarWidth = sidebarWidthFor(containerWidth);
		return {
			windowStart,
			days,
			columnWidth: columnWidthFor(containerWidth, days, sidebarWidth),
			sidebarWidth,
			rowHeight: ROW_HEIGHT,
			headerHeight: HEADER_HEIGHT,
		};
	}, [windowStart, days, containerWidth]);

	useEffect(() => {
		const el = ref.current;
		if (!el || !focusDate || !containerWidth) return;
		const x =
			dayDiff(
				windowStart,
				typeof focusDate === "string" ? focusDate : focusDate.date,
			) * value.columnWidth;
		const visible = containerWidth - value.sidebarWidth;
		el.scrollLeft =
			x + value.columnWidth > visible ? Math.max(0, x - visible / 2) : 0;
	}, [focusDate, windowStart, containerWidth, value]);
	const cssVariables = {
		"--gantt-column-width": `${value.columnWidth}px`,
		"--gantt-header-height": `${HEADER_HEIGHT}px`,
		"--gantt-row-height": `var(--gantt-touch-row-height, ${ROW_HEIGHT}px)`,
		"--gantt-phase-height": `${PHASE_HEIGHT}px`,
		"--gantt-milestone-row-height": `${MILESTONE_ROW_HEIGHT}px`,
		"--gantt-milestones-height": `${MILESTONE_ROW_HEIGHT * milestoneRows}px`,
		"--gantt-sidebar-width": `${value.sidebarWidth}px`,
		gridTemplateColumns: "var(--gantt-sidebar-width) 1fr",
	} as CSSProperties;

	return (
		<GanttContext.Provider value={value}>
			<div
				ref={ref}
				className={`gantt relative isolate grid w-full overflow-x-auto rounded-xl border border-neutral-200 bg-white shadow-sm any-pointer-coarse:[--gantt-touch-row-height:3rem] ${className}`}
				style={cssVariables}
			>
				{children}
			</div>
		</GanttContext.Provider>
	);
}
