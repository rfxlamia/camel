// Adapted from Kibo UI Gantt (MIT), see NOTICE.md.
import { type CSSProperties, type ReactNode, useRef } from "react";
import {
	ganttMilestoneLaneClass,
	ganttPhaseClass,
	useGantt,
	useRowHighlight,
} from "./GanttContext";

function SidebarResize() {
	const { sidebarWidth, resizeSidebar, maxSidebarWidth = 560 } = useGantt();
	const origin = useRef(0);
	if (!resizeSidebar || maxSidebarWidth <= 160) return null;
	return (
		<div
			role="slider"
			tabIndex={0}
			aria-label="Task column width"
			aria-valuenow={sidebarWidth}
			aria-valuemin={160}
			aria-valuemax={maxSidebarWidth}
			className="group/grip absolute inset-y-0 -right-2 z-20 flex w-4 touch-none cursor-col-resize items-center justify-center focus-visible:outline-2 focus-visible:outline-focus hover:bg-primary-100/50"
			onPointerDown={(e) => {
				if (e.button !== 0 || !e.isPrimary) return;
				origin.current = e.clientX - sidebarWidth;
				e.currentTarget.setPointerCapture(e.pointerId);
			}}
			onPointerMove={(e) => {
				if (e.currentTarget.hasPointerCapture(e.pointerId))
					resizeSidebar(e.clientX - origin.current);
			}}
			onKeyDown={(e) => {
				if (e.key === "ArrowRight") resizeSidebar(sidebarWidth + 16);
				else if (e.key === "ArrowLeft") resizeSidebar(sidebarWidth - 16);
				else if (e.key === "Home") resizeSidebar(160);
				else if (e.key === "End") resizeSidebar(maxSidebarWidth);
				else return;
				e.preventDefault();
			}}
		>
			<span
				aria-hidden
				className="h-5 w-1 rounded bg-neutral-300 opacity-0 group-hover/grip:opacity-100 group-focus-visible/grip:opacity-100 any-pointer-coarse:opacity-100"
			/>
		</div>
	);
}

/** Sticky left column holding one group per phase. */
export function GanttSidebar({
	itemCount,
	title = "Roadmap",
	showMilestones = true,
	children,
}: {
	itemCount: number;
	title?: string;
	/** False leaves out the Phases lane (and the timeline must too). */
	showMilestones?: boolean;
	children: ReactNode;
}) {
	return (
		<div
			className="sticky left-0 z-30 min-h-full border-neutral-200 border-r bg-white"
			data-roadmap-ui="gantt-sidebar"
		>
			<div
				className="gantt-header sticky top-0 z-10 flex items-end justify-between gap-2 border-neutral-200 border-b bg-white px-3 pb-2"
				style={{ height: "var(--gantt-header-height)" }}
			>
				<SidebarResize />
				<span className="font-semibold text-ink text-sm">{title}</span>
				<span className="text-neutral-600 text-xs tabular-nums">
					{itemCount} {itemCount === 1 ? "task" : "tasks"}
				</span>
			</div>
			{showMilestones && (
				<div
					className={`flex items-center gap-2 px-3 text-neutral-600 text-xs ${ganttMilestoneLaneClass}`}
				>
					<span
						aria-hidden
						className="size-2.5 shrink-0 rotate-45 rounded-[3px] border border-primary-500 bg-primary-100 shadow-[inset_0_1px_0_rgb(255_255_255/0.8)]"
					/>
					Phases
				</div>
			)}
			{children}
		</div>
	);
}

export interface GanttSidebarGroupProps {
	/** Shared with the timeline half so both halves carry the phase name. */
	labelId: string;
	name: string;
	count: number;
	/** Colour class for the mark, e.g. `bg-cat-sky-500`. */
	dotClassName: string;
	/** Same pastel as this phase's bars, so the band matches the timeline. */
	bandClassName: string;
	/** Inline colours for a mark or band with no class, such as a custom colour. */
	dotStyle?: CSSProperties;
	bandStyle?: CSSProperties;
	/** Extra content at the end of the header, such as a progress chip. */
	aside?: ReactNode;
	children: ReactNode;
}

/** A phase: its header row (dot, caps name, count), then one row per item. */
export function GanttSidebarGroup({
	labelId,
	name,
	count,
	dotClassName,
	bandClassName,
	dotStyle,
	bandStyle,
	aside,
	children,
}: GanttSidebarGroupProps) {
	if (useGantt().flatGroups) return <>{children}</>;
	return (
		<div role="group" aria-labelledby={labelId}>
			<div
				data-testid="gantt-phase-header"
				data-phase={name}
				className={`flex min-w-0 items-center gap-2 px-3 ${bandClassName} ${ganttPhaseClass}`}
				style={bandStyle}
			>
				<span
					aria-hidden
					data-testid="gantt-phase-dot"
					className={`size-4 shrink-0 rounded-md shadow-[inset_0_1px_0_rgb(255_255_255/0.7)] ${dotClassName}`}
					style={dotStyle}
				/>
				<span
					id={labelId}
					title={name}
					className="min-w-0 truncate font-semibold text-neutral-700 text-xs uppercase tracking-[0.07em]"
				>
					{name}
				</span>
				<span
					data-testid="gantt-phase-count"
					className="ml-auto shrink-0 text-neutral-600 text-xs tabular-nums"
				>
					{count}
				</span>
				{aside && <span className="sr-only">{aside}</span>}
			</div>
			<ul className="m-0 list-none p-0">{children}</ul>
		</div>
	);
}

/** One item in the sidebar; the same height as its timeline row. */
export function GanttSidebarItem({
	children,
	rowId,
}: {
	children: ReactNode;
	rowId?: string;
}) {
	return (
		<li
			{...useRowHighlight(rowId)}
			className="relative min-w-0 overflow-hidden data-row-highlight:bg-primary-500/5"
			style={{ height: "var(--gantt-row-height)" }}
		>
			{children}
		</li>
	);
}
