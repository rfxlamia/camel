import { ChevronDown } from "lucide-react";
import { tagClass } from "../../shared/atomClasses";
import { rollup } from "../../shared/trackerRollup";
import { describeTotal } from "./estimateTime";
import type { TrackerSprint, WorkItem } from "./trackerTypes";

/** Name, state and size of one group on Planning; takes focus when a row is gone. */
export function TrackerPlanningGroupHeading({
	name,
	sprint = null,
	items,
	shown,
	showEstimates,
	open,
	onToggle,
}: {
	name: string;
	/** Not given for a group that is not a sprint. */
	sprint?: TrackerSprint | null;
	/** All its Tasks, also those a filter hides. */
	items: readonly WorkItem[];
	/** How many of them the filter leaves; not given without a filter. */
	shown?: number;
	/** Adds the time its Tasks take (#410). */
	showEstimates: boolean;
	/** Whether its Tasks show. */
	open: boolean;
	onToggle: () => void;
}) {
	const progress = sprint ? rollup([...items]) : null;
	const backlog = !sprint && name === "No sprint";
	const total = showEstimates ? describeTotal(items) : null;
	return (
		<div className="flex flex-wrap items-center gap-x-2 gap-y-1">
			<button
				type="button"
				aria-label={`Tasks of ${name}`}
				aria-expanded={open}
				onClick={onToggle}
				className="-ml-1.5 inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted hover:bg-subtle hover:text-content focus-visible:outline-2 focus-visible:outline-focus any-pointer-coarse:size-11"
			>
				<ChevronDown
					size={16}
					aria-hidden
					className={open ? "" : "-rotate-90"}
				/>
			</button>
			<h3
				tabIndex={-1}
				data-planning-group={sprint?.id ?? "none"}
				className="rounded-sm font-semibold text-content text-sm wrap-anywhere focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
			>
				{backlog ? "Backlog" : name}
			</h3>
			{sprint?.state === "running" && (
				<span className={`${tagClass} bg-success-100 text-success-900`}>
					Running
				</span>
			)}
			{sprint?.state === "planned" && (
				<span className={`${tagClass} bg-primary-100 text-primary-900`}>
					Upcoming
				</span>
			)}
			{sprint?.overdue && (
				<span className={`${tagClass} bg-warning-100 text-warning-900`}>
					Overdue
				</span>
			)}
			{backlog && shown === undefined && (
				<span aria-hidden className="text-muted text-xs tabular-nums">
					{items.length}
				</span>
			)}
			<span
				className={
					shown === undefined && (backlog || progress?.kind === "percent")
						? "sr-only"
						: "text-muted text-xs tabular-nums"
				}
			>
				{shown === undefined ? "" : `${shown} of `}
				{items.length} {items.length === 1 ? "task" : "tasks"}
			</span>
			{progress?.kind === "percent" && (
				<span className="inline-flex items-center gap-1.5 font-medium text-content text-xs tabular-nums">
					<span
						aria-hidden
						className="size-3.5 rounded-full bg-neutral-400 p-0.5"
						style={{
							backgroundImage: `conic-gradient(var(--color-primary-600) ${progress.ratio * 100}%, transparent 0)`,
						}}
					>
						<span className="block size-full rounded-full bg-primary-100" />
					</span>
					<span aria-hidden>
						{progress.completed}/{progress.total}
					</span>
					<span className="sr-only">
						{progress.completed} of {progress.total} done
					</span>
				</span>
			)}
			{backlog && (
				<span className="text-muted text-xs">Open tasks without a sprint</span>
			)}
			{total && (
				<span
					className={
						total === "Nothing estimated"
							? "sr-only"
							: "text-muted text-xs tabular-nums"
					}
				>
					{total}
				</span>
			)}
		</div>
	);
}
