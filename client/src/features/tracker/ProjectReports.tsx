import { ListChecks } from "lucide-react";
import { useId, useState } from "react";
import { Link } from "react-router";
import { linkClass } from "../../shared/atomClasses";
import { formatDueDate, formatDueRange } from "../../shared/boardViewUtils";
import { taskPath, useTaskLink } from "../../shared/taskLink";
import { rollup } from "../../shared/trackerRollup";
import { UserAvatar } from "../../shared/UserAvatar";
import { useWorkspace } from "../../shared/WorkspaceContext";
import { FlowAndWorkload, MetricHelp } from "./ReportPerformance";
import { TrackerBaselines } from "./TrackerBaselines";
import { BurndownBody } from "./TrackerBurndown";
import { TrackerEndedSprints } from "./TrackerEndedSprints";

import { TrackerSprintReport } from "./TrackerSprintReport";
import type { useProjectSprints } from "./useProjectSprints";
import type { TrackerProjectData } from "./useTrackerProjectData";

export function ProjectReports({
	data,
	sprints,
}: {
	sprints: Pick<
		ReturnType<typeof useProjectSprints>,
		"sprints" | "loaded" | "failed" | "reload"
	>;
	data: Pick<
		TrackerProjectData,
		"project" | "projectItems" | "itemsByPhase" | "loadData"
	>;
}) {
	const { activeWorkspaceId: workspaceId } = useWorkspace();
	const [expanded, setExpanded] = useState(false);
	const listId = useId();
	const taskLink = useTaskLink();
	const { project, projectItems: items } = data;
	if (!project || workspaceId === null) return null;
	const running = project.sprintsEnabled
		? sprints.sprints.find((s) => s.state === "running")
		: undefined;
	const progress = rollup(items);
	return (
		<section
			aria-label="Project reports"
			className="relative col-span-full grid w-full min-w-0 grid-cols-1 gap-y-7 px-4 pt-4 pb-8 text-content text-[15px] md:px-6 [&_h2]:font-semibold [&_h2]:text-[18px] [&_h2]:tracking-tight [&_summary]:list-none [&_summary::-webkit-details-marker]:hidden [&_button:active]:opacity-70"
		>
			<div className="-mb-3 flex items-center">
				<h2>Project performance</h2>
				<MetricHelp />
			</div>
			<FlowAndWorkload
				items={items}
				key={project.id}
				workspaceId={workspaceId}
				project={project}
				delivery={
					<div className="min-w-0 @min-[54rem]/project:grid @min-[54rem]/project:row-span-3 @min-[54rem]/project:grid-rows-subgrid @min-[54rem]/project:items-start">
						<p className="text-sm text-label">Project progress</p>
						{progress.kind === "percent" ? (
							<div
								className="mt-1 font-semibold text-[32px] leading-10 tracking-tight tabular-nums text-cat-mint-700"
								role="progressbar"
								aria-label="Project completion"
								aria-valuenow={Math.round(progress.ratio * 100)}
							>
								{Math.round(progress.ratio * 100)}%
							</div>
						) : (
							<p>
								{progress.kind === "no-tasks" ? "No tasks" : "No active work"}
							</p>
						)}
						{items.length > 0 && (
							<button
								type="button"
								aria-expanded={expanded}
								aria-controls={expanded ? listId : undefined}
								onClick={() => setExpanded(!expanded)}
								className="flex w-fit cursor-pointer items-center gap-1.5 py-1 text-sm font-medium text-primary-700 hover:underline any-pointer-coarse:min-h-11"
							>
								<ListChecks size={16} aria-hidden />
								<span className="sr-only">
									{expanded ? "Close project items" : "View project items"}
								</span>
								{progress.kind === "percent"
									? `${progress.completed} of ${progress.total} ${progress.total === 1 ? "task" : "tasks"}`
									: "Project items"}
							</button>
						)}
					</div>
				}
			>
				{expanded && items.length > 0 && (
					<section id={listId}>
						<h2>Project items ({items.length})</h2>
						<ul className="mt-3 divide-y divide-line">
							{items.map((item) => (
								<li key={item.id}>
									<Link
										className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-sm px-2 py-3 hover:bg-subtle"
										{...taskLink(taskPath(item.key))}
									>
										<span className="text-muted">{item.key}</span>
										<span className="min-w-0 flex-1 basis-48 font-medium wrap-anywhere">
											{item.title}
										</span>
										<span className="text-label wrap-anywhere">
											{item.status.name}
										</span>
										<span className="flex min-w-0 flex-wrap gap-1">
											{item.assignees.length === 0 ? (
												<span className="text-muted">Unassigned</span>
											) : (
												item.assignees.map((person) => (
													<span key={person.id} title={person.displayName}>
														<UserAvatar
															userId={person.id}
															name={person.displayName}
															size={24}
														/>
													</span>
												))
											)}
										</span>
									</Link>
								</li>
							))}
						</ul>
					</section>
				)}
				<section className="min-w-0 border-t border-line pt-6 empty:hidden">
					{sprints.failed ? (
						<p role="alert">
							Couldn’t load sprints.{" "}
							<button
								className={linkClass}
								type="button"
								onClick={() => void sprints.reload()}
							>
								Retry sprints
							</button>
						</p>
					) : (
						!sprints.loaded && <p role="status">Loading sprints…</p>
					)}
					{running && (
						<div key={running.id} className="grid min-w-0 gap-4">
							<section className="grid min-w-0 items-start gap-x-8 gap-y-1 @min-[44rem]/project:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
								<div>
									<p className="mb-1 text-sm text-label">Current sprint</p>
									<h2 className="wrap-anywhere">{running.name}</h2>
								</div>
								<TrackerSprintReport
									workspaceId={workspaceId}
									sprintId={running.id}
									signals={[project, items, running.version]}
									showCapacity={false}
									reportView
									dates={formatDueRange(running.startDate, running.endDate)}
								/>
							</section>
							<div className="min-w-0">
								<BurndownBody
									workspaceId={workspaceId}
									sprintId={running.id}
									sprintName={running.name}
									ended={false}
									signals={[project, items, running.version]}
									reportView
								/>
							</div>
						</div>
					)}
				</section>
			</FlowAndWorkload>
			<TrackerEndedSprints
				reportView
				workspaceId={workspaceId}
				sprints={sprints.sprints}
				estimatesOn={project.timeEstimatesEnabled ?? false}
			/>
			<section className="min-w-0 border-t border-line pt-6">
				<div className="mb-3 flex items-center justify-between gap-2">
					<h2 className="font-semibold text-strong">Schedule</h2>
				</div>
				<dl className="mb-3 flex flex-wrap gap-x-8 gap-y-2">
					{[
						["Start date", project.startDate],
						["End date", project.endDate],
					].map(([label, date]) => (
						<div key={label} className="flex flex-col gap-1">
							<dt className="text-muted">{label}</dt>
							<dd className="font-medium">
								{date
									? `${formatDueDate(date)}, ${date.slice(0, 4)}`
									: "Not set"}
							</dd>
						</div>
					))}
				</dl>
				<TrackerBaselines
					reportView
					key={project.id}
					workspaceId={workspaceId}
					project={project}
					itemsByPhase={data.itemsByPhase}
					onReload={data.loadData}
				/>
			</section>
		</section>
	);
}
