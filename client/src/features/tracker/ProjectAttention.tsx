import { AlertTriangle, ChevronRight, Clock, GitBranch } from "lucide-react";
import { Link } from "react-router";
import { formatDueDate } from "../../shared/boardViewUtils";
import { taskPath, useTaskLink } from "../../shared/taskLink";
import { isTaskOverdue } from "../../shared/trackerRollup";
import {
	type DependencyConflict,
	findConflicts,
} from "./trackerDependencyConflicts";
import { itemDates } from "./trackerTimelineModel";
import type { TrackerProject, WorkItem } from "./trackerTypes";
import { useProjectDependencies } from "./useProjectDependencies";

const summary =
	"flex flex-wrap items-center gap-2 cursor-pointer list-none py-2 text-sm font-medium hover:bg-neutral-100 focus-visible:outline-focus [&::-webkit-details-marker]:hidden";
const row =
	"flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2 text-sm hover:bg-neutral-100 focus-visible:outline-focus";

function explain({ predecessor, successor }: DependencyConflict) {
	const before = itemDates(predecessor);
	const after = itemDates(successor);
	if (!before || !after) return null;
	return `Starts ${formatDueDate(after.start)}, but ${predecessor.key} (${predecessor.title}) ends ${formatDueDate(before.end)}.`;
}

export function ProjectAttention({
	workspaceId,
	project,
	items,
}: {
	workspaceId: number;
	project: TrackerProject;
	items: WorkItem[];
}) {
	const { links, error } = useProjectDependencies(
		workspaceId,
		project.id,
		project,
	);
	const taskLink = useTaskLink();
	const late = items
		.map((item) =>
			item.source === "board" && item.dueDate
				? { ...item, endDate: item.dueDate }
				: item,
		)
		.filter(isTaskOverdue)
		.sort((a, b) => (a.endDate ?? "").localeCompare(b.endDate ?? ""));
	const conflicts = error ? [] : findConflicts(items, links);
	if (!late.length && !conflicts.length && !error) return null;
	return (
		<>
			{(late.length > 0 || conflicts.length > 0) && (
				<section aria-label="Needs attention" className="space-y-1">
					<h2 className="flex items-center gap-2 font-semibold text-content">
						<AlertTriangle aria-hidden size={16} className="text-warning-900" />
						Needs attention
					</h2>
					{late.length > 0 && (
						<details className="group">
							<summary className={summary}>
								<ChevronRight
									aria-hidden
									size={14}
									className="text-neutral-700 group-open:rotate-90"
								/>
								<Clock aria-hidden size={16} className="text-error-900" />
								{late.length} overdue {late.length === 1 ? "task" : "tasks"}
							</summary>
							<ul className="ml-2 border-l border-neutral-200 pl-4">
								{late.map((task) => (
									<li key={task.id}>
										<Link {...taskLink(taskPath(task.key))} className={row}>
											<span className="text-sm text-neutral-700">
												{task.key}
											</span>
											<span className="min-w-0 flex-1 wrap-anywhere">
												{task.title}
											</span>
											{task.endDate && (
												<time
													dateTime={task.endDate}
													className="text-sm text-error-900"
												>
													Due {formatDueDate(task.endDate)}
												</time>
											)}
										</Link>
									</li>
								))}
							</ul>
						</details>
					)}
					{conflicts.length > 0 && (
						<details className="group">
							<summary className={summary}>
								<ChevronRight
									aria-hidden
									size={14}
									className="text-neutral-700 group-open:rotate-90"
								/>
								<GitBranch aria-hidden size={16} className="text-warning-900" />
								{conflicts.length} scheduling{" "}
								{conflicts.length === 1 ? "conflict" : "conflicts"}
							</summary>
							<ul className="ml-2 border-l border-neutral-200 pl-4">
								{conflicts.map(({ predecessor, successor }) => (
									<li key={`${predecessor.id}-${successor.id}`}>
										<Link
											{...taskLink(taskPath(successor.key))}
											className={row}
										>
											<span className="text-sm text-neutral-700">
												{successor.key}
											</span>
											<span className="min-w-0 flex-1 wrap-anywhere">
												{successor.title}
											</span>
											<span className="w-full text-sm text-neutral-700 wrap-anywhere">
												{explain({ predecessor, successor })}
											</span>
										</Link>
									</li>
								))}
							</ul>
							<Link
								className="inline-block ml-6 py-1 text-sm font-medium text-primary-700 hover:underline"
								to="?view=timeline"
							>
								Open in Timeline
							</Link>
						</details>
					)}
				</section>
			)}
			{error && (
				<p role="status" className="text-sm text-neutral-700">
					Couldn't check scheduling conflicts.
				</p>
			)}
		</>
	);
}
