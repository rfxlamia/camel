// Adapted from Kibo UI Gantt (MIT), see NOTICE.md.
import { useDraggable } from "@dnd-kit/core";
import type { CSSProperties, ReactNode } from "react";
import { ganttPhaseClass, useGantt, useRowHighlight } from "./GanttContext";
import { useDragPreview } from "./GanttFeatureDrag";
import { type DragMode, placeBar, shiftSpan } from "./ganttDates";

/** The rows under the header, one group per phase. */
export function GanttFeatureList({ children }: { children: ReactNode }) {
	return <div className="relative">{children}</div>;
}

/** A phase band and the scheduled rows beneath it. */
export function GanttFeatureListGroup({
	labelId,
	bandClassName,
	bandStyle,
	band,
	children,
}: {
	labelId: string;
	/** Same pastel as the sidebar phase band. */
	bandClassName: string;
	/** Inline colour for a band with no class, such as a custom colour. */
	bandStyle?: CSSProperties;
	/**
	 * What the band shows on screen, kept in view while the timeline scrolls.
	 * Hidden from screen readers: give them the same text through the
	 * sidebar's `aside`.
	 */
	band?: ReactNode;
	children: ReactNode;
}) {
	if (useGantt().flatGroups) return <>{children}</>;
	return (
		<div role="group" aria-labelledby={labelId}>
			<div
				aria-hidden
				data-testid="gantt-phase-separator"
				className={`${bandClassName} ${ganttPhaseClass} ${band ? "flex items-center overflow-hidden whitespace-nowrap" : ""}`}
				style={bandStyle}
			>
				{band && (
					<div
						className={`pointer-events-none sticky left-2 z-20 flex min-w-0 max-w-full items-center gap-1.5 rounded-md px-1.5 ${bandClassName}`}
						style={bandStyle}
					>
						{band}
					</div>
				)}
			</div>
			{children}
		</div>
	);
}

/** One timeline row; every sidebar item has exactly one. */
export function GanttFeatureRow({
	children,
	rowId,
}: {
	children?: ReactNode;
	rowId?: string;
}) {
	return (
		<div
			data-gantt-row
			{...useRowHighlight(rowId)}
			className="relative flex items-center data-row-highlight:bg-primary-500/5"
			style={{ height: "var(--gantt-row-height)" }}
		>
			{children}
		</div>
	);
}

export interface GanttFeatureItemProps {
	id: string;
	/** First day (`YYYY-MM-DD`), which may lie before the window. */
	start: string;
	/** Last day, inclusive, which may lie after the window. */
	end: string;
	/** Accessible description of the bar. */
	label: string;
	className?: string;
	/** Inline style for the bar, such as a custom `--roadmap-accent`. */
	style?: CSSProperties;
	/** Makes the bar a button; inside a GanttDragArea it can also be dragged. */
	onOpen?: () => void;
	/** Keeps the bar in place, also inside a GanttDragArea; it still opens. */
	locked?: boolean;
	barActions?: ReactNode;
	children?: ReactNode;
}

export function ganttBarBox(startCol: number, span: number) {
	return {
		left: `calc(var(--gantt-column-width) * ${startCol})`,
		width: `calc(var(--gantt-column-width) * ${span})`,
		top: "var(--gantt-bar-inset, 8px)",
		height: "calc(var(--gantt-row-height) - 2 * var(--gantt-bar-inset, 8px))",
	};
}
/** A bar placed by day column inside its row, drawn where a drag would drop it. */
export function GanttFeatureItem({
	id,
	start,
	end,
	label,
	className = "",
	style,
	onOpen,
	locked = false,
	barActions,
	children,
}: GanttFeatureItemProps) {
	const { windowStart, days } = useGantt();
	const preview = useDragPreview();
	const canReschedule = preview !== undefined && !locked;
	const span =
		preview?.featureId === id
			? shiftSpan({ start, end }, preview.mode, preview.days)
			: { start, end };
	const bar = placeBar(span, windowStart, days);
	if (!bar) return null;
	const shape = `${bar.clippedStart ? "rounded-l-none" : "rounded-l-full"} ${
		bar.clippedEnd ? "rounded-r-none" : "rounded-r-full"
	}`;
	const box = ganttBarBox(bar.startCol, bar.span);
	if (!onOpen) {
		return (
			<div
				role="img"
				aria-label={label}
				title={label}
				className={`absolute z-10 overflow-hidden ${shape} ${className}`}
				style={{ ...style, ...box }}
			>
				{children}
			</div>
		);
	}
	return (
		<div
			data-gantt-feature={id}
			className="group/bar absolute z-10"
			style={box}
		>
			<BarBody
				id={id}
				label={label}
				canReschedule={canReschedule}
				onOpen={onOpen}
				className={`${shape} ${className}`}
				style={style}
			>
				{children}
			</BarBody>
			{canReschedule && !bar.clippedStart && (
				<EdgeHandle id={id} mode="start" />
			)}
			{canReschedule && !bar.clippedEnd && <EdgeHandle id={id} mode="end" />}
			{barActions}
		</div>
	);
}

function BarBody({
	id,
	label,
	canReschedule,
	onOpen,
	className,
	style,
	children,
}: {
	id: string;
	label: string;
	canReschedule: boolean;
	onOpen: () => void;
	className: string;
	style?: CSSProperties;
	children?: ReactNode;
}) {
	const { listeners, setNodeRef, isDragging } = useDraggable({
		id: `${id}:move`,
		disabled: !canReschedule,
		data: { featureId: id, mode: "move" },
	});
	const cursor = canReschedule ? "cursor-grab" : "cursor-pointer";
	return (
		<button
			ref={setNodeRef}
			type="button"
			aria-label={label}
			title={label}
			onClick={onOpen}
			className={`relative block h-full w-full overflow-hidden text-left focus-visible:outline-2 focus-visible:outline-primary-600 focus-visible:outline-offset-2 ${
				isDragging ? "cursor-grabbing shadow-md" : cursor
			} ${className}`}
			style={style}
			{...listeners}
		>
			{children}
		</button>
	);
}

function EdgeHandle({
	id,
	mode,
}: {
	id: string;
	mode: Exclude<DragMode, "move">;
}) {
	const { listeners, setNodeRef } = useDraggable({
		id: `${id}:${mode}`,
		data: { featureId: id, mode },
	});
	return (
		<div
			ref={setNodeRef}
			aria-hidden
			data-resize-edge={mode}
			data-testid={`gantt-bar-${mode}-handle`}
			className={`absolute inset-y-0 z-10 w-2.5 cursor-col-resize ${
				mode === "start" ? "left-0" : "right-0"
			}`}
			{...listeners}
		/>
	);
}
