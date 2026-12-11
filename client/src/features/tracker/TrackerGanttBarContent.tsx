import { Check } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { formatDueRange } from "../../shared/boardViewUtils";
import { UserAvatar } from "../../shared/UserAvatar";
import type { TimelineRow } from "./trackerTimelineModel";

/**
 * What a timeline bar shows (Kanbo style): its progress as a light fill, then
 * the first assignee, the item's own dates, its percent and a check when done.
 * The accessible bar label retains the dates and progress at every width.
 */
export function TrackerGanttBarContent({ row }: { row: TimelineRow }) {
	const { item, dates, percent } = row;
	const first = item.assignees[0];
	const completed = item.status.category === "completed";
	return (
		<>
			<span
				aria-hidden
				className="absolute inset-y-0 left-0 bg-current opacity-20"
				style={{ width: `${percent}%` }}
			/>
			<span className="@container/bar block h-full" aria-hidden>
				<span className="relative flex h-full min-w-0 items-center gap-1 px-1 text-xs @max-[3.5rem]/bar:gap-0 @max-[3.5rem]/bar:px-0.5">
					{first && (
						<span
							data-testid="gantt-bar-avatar"
							className={
								completed
									? "shrink-0 @max-[5.5rem]/bar:hidden"
									: "shrink-0 @max-[4.25rem]/bar:hidden"
							}
						>
							<UserAvatar
								userId={first.id}
								name={first.displayName || first.username}
								size={20}
							/>
						</span>
					)}
					<BarDateRange
						label={dates && formatDueRange(dates.start, dates.end)}
					/>
					<span
						data-testid="gantt-bar-percent"
						className="shrink-0 tabular-nums"
					>
						{percent}%
					</span>
					{completed && (
						<Check
							data-testid="gantt-bar-done"
							aria-hidden
							className="size-3.5 shrink-0 @max-[3.5rem]/bar:hidden"
							strokeWidth={3}
						/>
					)}
				</span>
			</span>
		</>
	);
}

function BarDateRange({ label }: { label: string | null }) {
	const slotRef = useRef<HTMLSpanElement>(null);
	const textRef = useRef<HTMLSpanElement>(null);
	const [fits, setFits] = useState(false);

	useLayoutEffect(() => {
		const slot = slotRef.current;
		const text = textRef.current;
		if (!slot || !text) return;

		const measure = () => {
			const required = text.getBoundingClientRect().width;
			setFits(required > 0 && required <= slot.getBoundingClientRect().width);
		};
		measure();
		if (typeof ResizeObserver === "undefined") return;

		const observer = new ResizeObserver(measure);
		observer.observe(slot);
		observer.observe(text);
		return () => observer.disconnect();
	}, []);

	return (
		<span ref={slotRef} className="min-w-0 flex-1 overflow-hidden">
			<span
				ref={textRef}
				data-testid="gantt-bar-range"
				className="block w-max whitespace-nowrap font-medium tabular-nums"
				style={{ visibility: fits ? "visible" : "hidden" }}
			>
				{label}
			</span>
		</span>
	);
}
