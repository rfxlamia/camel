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

const RowContext = createContext<{
	active?: string;
	hover: (id?: string) => void;
	focus: (id?: string) => void;
}>({ hover: () => undefined, focus: () => undefined });
export function useActiveRow() {
	return useContext(RowContext).active;
}
export function useRowHighlight(id?: string) {
	const { active, hover, focus } = useContext(RowContext);
	if (!id) return {};
	return {
		"data-row-highlight": active === id || undefined,
		onPointerEnter: (event: React.PointerEvent) => {
			if (event.pointerType !== "touch") hover(id);
		},
		onPointerLeave: () => hover(),
		onPointerCancel: () => hover(),
		onFocus: () => focus(id),
		onBlur: () => focus(),
	};
}

export interface GanttContextValue {
	flatGroups?: boolean;
	resizeSidebar?: (width: number) => void;
	maxSidebarWidth?: number;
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
export const PHASE_HEIGHT = 32;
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

function sidebarWidthFor(containerWidth: number, wide = false): number {
	if (containerWidth <= 0) return FALLBACK_SIDEBAR_WIDTH;
	if (wide)
		return Math.min(340, Math.max(160, Math.round(containerWidth * 0.28)));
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
	flatGroups?: boolean;
	resizableSidebar?: boolean;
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
	flatGroups = false,
	resizableSidebar = false,
	focusDate,
	windowStart,
	days,
	milestoneRows = 0,
	children,
	className = "",
}: GanttProviderProps) {
	const ref = useRef<HTMLDivElement>(null);
	const [hovered, hover] = useState<string>();
	const [focused, focus] = useState<string>();
	const highlight = useMemo(
		() => ({ active: hovered ?? focused, hover, focus }),
		[hovered, focused],
	);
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

	const [width, setWidth] = useState<number>();
	const maxSidebarWidth = containerWidth
		? Math.max(160, Math.min(560, containerWidth - 144))
		: 560;
	const value = useMemo<GanttContextValue>(() => {
		const sidebarWidth =
			width === undefined
				? sidebarWidthFor(containerWidth, resizableSidebar)
				: Math.max(160, Math.min(width, maxSidebarWidth));
		return {
			flatGroups,
			resizeSidebar: resizableSidebar ? setWidth : undefined,
			maxSidebarWidth,
			windowStart,
			days,
			columnWidth: columnWidthFor(containerWidth, days, sidebarWidth),
			sidebarWidth,
			rowHeight: ROW_HEIGHT,
			headerHeight: HEADER_HEIGHT,
		};
	}, [
		windowStart,
		days,
		containerWidth,
		width,
		maxSidebarWidth,
		resizableSidebar,
		flatGroups,
	]);
	const lastFocus = useRef<{
		date: typeof focusDate;
		start: string;
		width: number;
		days: number;
	} | null>(null);

	useEffect(() => {
		const el = ref.current;
		if (!el || !focusDate || !containerWidth) return;
		const prev = lastFocus.current;
		if (
			prev?.date === focusDate &&
			prev.start === windowStart &&
			prev.width === containerWidth &&
			prev.days === days
		)
			return;
		lastFocus.current = {
			date: focusDate,
			start: windowStart,
			width: containerWidth,
			days,
		};
		const x =
			dayDiff(
				windowStart,
				typeof focusDate === "string" ? focusDate : focusDate.date,
			) * value.columnWidth;
		const visible = containerWidth - value.sidebarWidth;
		el.scrollLeft =
			x + value.columnWidth > visible ? Math.max(0, x - visible / 2) : 0;
	}, [focusDate, windowStart, containerWidth, value, days]);
	const cssVariables = {
		"--gantt-column-width": `${value.columnWidth}px`,
		"--gantt-header-height": `${HEADER_HEIGHT}px`,
		"--gantt-row-height": `var(--gantt-touch-row-height, ${ROW_HEIGHT}px)`,
		"--gantt-phase-height": `${flatGroups ? 0 : PHASE_HEIGHT}px`,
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
				<RowContext.Provider value={highlight}>{children}</RowContext.Provider>
			</div>
		</GanttContext.Provider>
	);
}
