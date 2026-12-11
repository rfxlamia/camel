// Adapted from Kibo UI Gantt (MIT), see NOTICE.md.
import type { ReactNode } from "react";

/** The rows under the header, one group per phase. */
export function GanttFeatureList({ children }: { children: ReactNode }) {
	return <div className="relative space-y-4 py-2">{children}</div>;
}

/** A phase's rows; the top padding lines up with the sidebar group header. */
export function GanttFeatureListGroup({
	labelId,
	children,
}: {
	labelId: string;
	children: ReactNode;
}) {
	return (
		<div
			role="group"
			aria-labelledby={labelId}
			style={{ paddingTop: "var(--gantt-row-height)" }}
		>
			{children}
		</div>
	);
}

/** One timeline row; every sidebar item has exactly one. */
export function GanttFeatureRow({ children }: { children?: ReactNode }) {
	return (
		<div
			data-gantt-row
			className="relative flex items-center"
			style={{ height: "var(--gantt-row-height)" }}
		>
			{children}
		</div>
	);
}

export interface GanttFeatureItemProps {
	/** 0-based day column the bar starts in. */
	startCol: number;
	/** Days covered, end inclusive. */
	span: number;
	/** Accessible description of the bar. */
	label: string;
	className?: string;
	children?: ReactNode;
}

/** A bar placed by day column inside its row. */
export function GanttFeatureItem({
	startCol,
	span,
	label,
	className = "",
	children,
}: GanttFeatureItemProps) {
	return (
		<div
			role="img"
			aria-label={label}
			title={label}
			className={`absolute overflow-hidden ${className}`}
			style={{
				left: `calc(var(--gantt-column-width) * ${startCol})`,
				width: `calc(var(--gantt-column-width) * ${span})`,
				top: 6,
				height: "calc(var(--gantt-row-height) - 12px)",
			}}
		>
			{children}
		</div>
	);
}
