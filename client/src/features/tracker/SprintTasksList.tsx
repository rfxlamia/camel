import { tagClass } from "../../shared/atomClasses";
import { describeEndedEstimate } from "./estimateTime";
import { Chip } from "./ReportKpi";
import { ScrollPopover } from "./ScrollPopover";
import type { SprintHistoryTask } from "./trackerSprintApi";

/** Rows the Reports list shows before the rest moves into "View all". */
const MAX_ROWS = 5;

function outcome(task: SprintHistoryTask): string {
	if (task.outcome === "completed") return "Completed";
	if (task.outcome === "canceled") return "Canceled";
	if (task.outcome === "removed") return "Removed";
	return `Moved to ${task.destination ?? "No sprint"}`;
}

function Row({ task }: { task: SprintHistoryTask }) {
	const tone =
		task.outcome === "completed"
			? "good"
			: task.outcome === "canceled"
				? "bad"
				: "flat";
	return (
		<li className="flex flex-wrap items-center gap-x-3 gap-y-1 border-line border-b py-2.5 last:border-0">
			<span className="flex min-w-0 flex-1 basis-full flex-wrap items-baseline gap-x-2 gap-y-1 sm:basis-0">
				{task.key && (
					<span className="shrink-0 text-label text-sm tabular-nums">
						{task.key}
					</span>
				)}
				<span className="font-medium text-content wrap-anywhere">
					{task.title}
				</span>
				{!task.fromStart && <Chip tone="flat">Added later</Chip>}
			</span>
			{task.estimate && (
				<span className="text-label text-sm tabular-nums">
					{describeEndedEstimate(task.estimate.from, task.estimate.to)}
				</span>
			)}
			<Chip tone={tone}>{outcome(task)}</Chip>
		</li>
	);
}

function TaskRow({
	task,
	report,
}: {
	task: SprintHistoryTask;
	report?: boolean;
}) {
	if (report) return <Row task={task} />;
	return (
		<li className="flex flex-wrap items-center gap-x-3 gap-y-0.5 py-1.5 text-sm">
			<span className="flex min-w-0 flex-1 basis-full flex-wrap items-center gap-x-3 gap-y-1 sm:basis-0">
				{task.key && (
					<span className="shrink-0 text-muted text-xs tabular-nums">
						{task.key}
					</span>
				)}
				<span className="text-content wrap-anywhere">{task.title}</span>
				{!task.fromStart && (
					<span className={`${tagClass} bg-neutral-100 text-neutral-700`}>
						Added later
					</span>
				)}
			</span>
			{task.estimate && (
				<span className="text-muted text-xs tabular-nums">
					{describeEndedEstimate(task.estimate.from, task.estimate.to)}
				</span>
			)}
			<span className="text-muted text-xs wrap-anywhere">{outcome(task)}</span>
		</li>
	);
}

/**
 * The tasks of an ended sprint. With `limited` (Reports) a long sprint shows
 * only what did not go as planned, and the full list opens in a popover.
 */
export function SprintTasksList({
	tasks,
	sprintName,
	limited,
}: {
	tasks: SprintHistoryTask[];
	sprintName: string;
	limited: boolean;
}) {
	const exceptions = tasks.filter(
		(task) => task.outcome !== "completed" || !task.fromStart,
	);
	const shown =
		limited && tasks.length > MAX_ROWS ? exceptions.slice(0, MAX_ROWS) : tasks;
	const hidden = tasks.length - shown.length;
	return (
		<>
			{shown.length > 0 && (
				<ul
					aria-label={`Tasks of ${sprintName}`}
					className="mt-3 flex flex-col"
				>
					{shown.map((task) => (
						<TaskRow key={task.id} task={task} report={limited} />
					))}
				</ul>
			)}
			{hidden > 0 && (
				<div className="mt-2 flex flex-wrap items-center gap-x-3 text-sm text-label">
					<span>
						{exceptions.length <= MAX_ROWS
							? `${hidden} completed as planned`
							: `${hidden} more tasks`}
					</span>
					<ScrollPopover
						triggerText={`View all ${tasks.length} tasks`}
						triggerLabel={`View all ${tasks.length} tasks`}
						dialogLabel={`All tasks of ${sprintName}`}
					>
						<ul aria-label={`All tasks of ${sprintName}`}>
							{tasks.map((task) => (
								<TaskRow key={task.id} task={task} report={limited} />
							))}
						</ul>
					</ScrollPopover>
				</div>
			)}
		</>
	);
}
