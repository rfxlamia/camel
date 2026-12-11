// Adapted from Kibo UI Gantt (MIT), see NOTICE.md.
import type { ReactNode } from "react";
import { ganttMilestoneLaneClass, ganttPhaseClass } from "./GanttContext";

/** Sticky left column holding one group per phase. */
export function GanttSidebar({
	itemCount,
	hasMilestones,
	children,
}: {
	itemCount: number;
	hasMilestones: boolean;
	children: ReactNode;
}) {
	return (
		<div
			className="sticky left-0 z-30 min-h-full border-neutral-200 border-r bg-white"
			data-roadmap-ui="gantt-sidebar"
		>
			<div
				className="sticky top-0 z-10 flex items-end justify-between gap-2 border-neutral-200 border-b bg-white px-3 pb-2"
				style={{ height: "var(--gantt-header-height)" }}
			>
				<span className="font-semibold text-ink text-sm">Roadmap</span>
				<span className="text-neutral-600 text-xs tabular-nums">
					{itemCount} {itemCount === 1 ? "task" : "tasks"}
				</span>
			</div>
			{hasMilestones && (
				<div
					className={`flex items-start gap-2 px-3 py-2 text-neutral-700 text-xs ${ganttMilestoneLaneClass}`}
				>
					<span
						aria-hidden
						className="mt-0.5 size-2.5 shrink-0 rotate-45 rounded-[2px] border border-warning-500 bg-warning-100"
					/>
					Milestones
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
	/** Colour class for the dot, e.g. `bg-cat-sky-500`. */
	dotClassName: string;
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
	aside,
	children,
}: GanttSidebarGroupProps) {
	return (
		<div role="group" aria-labelledby={labelId}>
			<div
				data-testid="gantt-phase-header"
				data-phase={name}
				className={`flex min-w-0 items-center gap-2 px-3 ${ganttPhaseClass}`}
			>
				<span
					aria-hidden
					data-testid="gantt-phase-dot"
					className={`size-2 shrink-0 rounded-full ${dotClassName}`}
				/>
				<span
					id={labelId}
					title={name}
					className="min-w-0 truncate font-semibold text-neutral-800 text-xs uppercase tracking-[0.06em]"
				>
					{name}
				</span>
				<span
					data-testid="gantt-phase-count"
					className="shrink-0 text-neutral-600 text-xs tabular-nums"
				>
					{count}
				</span>
				{aside && (
					<span className="ml-auto max-w-[44%] shrink-0 text-right leading-none">
						{aside}
					</span>
				)}
			</div>
			<ul>{children}</ul>
		</div>
	);
}

/** One item in the sidebar; the same height as its timeline row. */
export function GanttSidebarItem({ children }: { children: ReactNode }) {
	return (
		<li
			className="relative flex min-w-0 flex-col justify-center px-3"
			style={{ height: "var(--gantt-row-height)" }}
		>
			{children}
		</li>
	);
}
