import { ListChecks } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { Link } from "react-router";
import { linkClass } from "../../shared/atomClasses";
import { taskPath, useTaskLink } from "../../shared/taskLink";
import { rollup } from "../../shared/trackerRollup";
import { UserAvatar } from "../../shared/UserAvatar";
import { useWorkspace } from "../../shared/WorkspaceContext";
import { Kpi } from "./ReportKpi";
import { FlowAndWorkload, MetricHelp } from "./ReportPerformance";
import { ReportSchedule } from "./ReportSchedule";
import { reportCard } from "./reportCard";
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
	const delivery = (
		<Kpi
			label="Project progress"
			value={
				progress.kind === "percent" ? (
					<span
						className="text-cat-mint-700"
						role="progressbar"
						aria-label="Project completion"
						aria-valuenow={Math.round(progress.ratio * 100)}
					>
						{Math.round(progress.ratio * 100)}%
					</span>
				) : (
					<span className="text-base">
						{progress.kind === "no-tasks" ? "No tasks" : "No active work"}
					</span>
				)
			}
		>
			{items.length > 0 && (
				<button
					type="button"
					aria-expanded={expanded}
					aria-controls={expanded ? listId : undefined}
					onClick={() => setExpanded(!expanded)}
					className="flex w-fit cursor-pointer items-center gap-1.5 text-sm font-medium text-primary-700 hover:underline any-pointer-coarse:min-h-11"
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
		</Kpi>
	);
	const changeRow = (chart: ReactNode, changes: ReactNode) => (
		<>
			<FlowAndWorkload
				heading={
					<div className="flex items-center">
						<h2>Project performance</h2>
						<MetricHelp />
					</div>
				}
				items={items}
				key={project.id}
				workspaceId={workspaceId}
				project={project}
				delivery={delivery}
				sprint={
					running && (
						<TrackerSprintReport
							workspaceId={workspaceId}
							sprintId={running.id}
							signals={[project, items, running.version]}
							showCapacity={false}
							reportView
							name={running.name}
						/>
					)
				}
				remaining={chart}
			>
				{expanded && items.length > 0 && (
					<section id={listId} className={`${reportCard} col-span-full`}>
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
				{(sprints.failed || !sprints.loaded) && (
					<section className="min-w-0 empty:hidden">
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
							<p role="status">Loading sprints…</p>
						)}
					</section>
				)}
			</FlowAndWorkload>
			<div className="grid min-w-0 gap-4 @min-[54rem]/project:grid-cols-2">
				{changes && (
					<div className={`${reportCard} flex flex-col`}>{changes}</div>
				)}
				<div className={`${reportCard} empty:hidden`}>
					<TrackerEndedSprints
						reportView
						workspaceId={workspaceId}
						sprints={sprints.sprints}
						estimatesOn={project.timeEstimatesEnabled ?? false}
					/>
				</div>
			</div>
			<ReportSchedule workspaceId={workspaceId} project={project} data={data} />
		</>
	);
	return (
		<section
			aria-label="Project reports"
			className="relative col-span-full grid w-full min-w-0 grid-cols-1 gap-4 px-4 pt-4 pb-8 text-content text-[15px] md:px-6 [&_h2]:font-semibold [&_h2]:text-[18px] [&_h2]:tracking-tight [&_summary]:list-none [&_summary::-webkit-details-marker]:hidden [&_button:active]:opacity-70"
		>
			{running ? (
				<BurndownBody
					key={running.id}
					workspaceId={workspaceId}
					sprintId={running.id}
					sprintName={running.name}
					ended={false}
					signals={[project, items, running.version]}
					reportView
					slots={({ chart, changes }) => changeRow(chart, changes)}
				/>
			) : (
				changeRow(null, null)
			)}
		</section>
	);
}
