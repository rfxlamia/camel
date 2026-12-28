import { Link } from "react-router";
import { linkClass } from "../../shared/atomClasses";
import { formatDueDate, formatDueRange } from "../../shared/boardViewUtils";
import { taskPath, useTaskLink } from "../../shared/taskLink";
import { rollup } from "../../shared/trackerRollup";
import { UserAvatar } from "../../shared/UserAvatar";
import { useWorkspace } from "../../shared/WorkspaceContext";
import { FlowAndWorkload } from "./ReportPerformance";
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
	const taskLink = useTaskLink();
	const { project, projectItems: items } = data;
	if (!project || workspaceId === null) return null;
	const running = project.sprintsEnabled
		? sprints.sprints.find((s) => s.state === "running")
		: undefined;
	const progress = rollup(items);
	const hasHistory = sprints.sprints.some((s) => s.state === "ended");
	return (
		<section
			aria-label="Project reports"
			className="mx-auto col-span-full grid w-full max-w-[88rem] min-w-0 grid-cols-1 gap-4 px-4 pt-3 pb-8 text-content text-sm md:px-6 @min-[54rem]/project:grid-cols-[minmax(0,1fr)_minmax(0,2.3fr)] [&_h2]:font-semibold [&_h2]:text-[1.125rem] [&_h2]:tracking-tight [&_summary]:list-none [&_summary::-webkit-details-marker]:hidden [&_summary]:text-primary-700 [&_summary:hover]:underline [&_summary]:underline-offset-4 [&_button:active]:opacity-70"
		>
			<section className="flex flex-wrap items-center justify-center gap-4 rounded-lg bg-cat-mint-100 p-5">
				{progress.kind === "percent" && (
					<div
						className="relative grid size-24 place-items-center font-bold text-[1.25rem] tracking-tight text-cat-mint-700 tabular-nums"
						role="progressbar"
						aria-label="Project completion"
						aria-valuenow={Math.round(progress.ratio * 100)}
					>
						<svg
							aria-hidden
							className="absolute inset-0 size-full -rotate-90"
							viewBox="0 0 100 100"
							fill="none"
							strokeWidth="9"
						>
							<circle
								cx="50"
								cy="50"
								r="44"
								stroke="currentColor"
								opacity=".12"
							/>
							<circle
								cx="50"
								cy="50"
								r="44"
								pathLength="100"
								stroke="currentColor"
								strokeDasharray={`${progress.ratio * 100} 100`}
							/>
						</svg>
						{Math.round(progress.ratio * 100)}%
					</div>
				)}
				<div className="min-w-0 flex-1 basis-24">
					<h2>Delivery</h2>
					<p className="mt-1 mb-2">
						{progress.kind === "percent"
							? `${progress.completed} of ${progress.total} ${progress.total === 1 ? "task" : "tasks"} complete`
							: progress.kind === "no-tasks"
								? "No tasks"
								: "No active work"}
					</p>
					{(project.sprintsEnabled || hasHistory) && (
						<Link className={linkClass} to="?view=planning">
							Planning
						</Link>
					)}
				</div>
			</section>
			<FlowAndWorkload
				items={items}
				key={project.id}
				workspaceId={workspaceId}
				project={project}
			/>
			<section className="col-span-full min-w-0 empty:hidden">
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
					<div
						key={running.id}
						className="grid min-w-0 grid-cols-1 gap-5 rounded-lg bg-subtle p-5 @min-[54rem]/project:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"
					>
						<section className="min-w-0">
							<h3 className="mb-2 font-medium text-label text-sm">
								Current sprint
							</h3>
							<p className="font-semibold text-[1.5rem] leading-tight tracking-tight wrap-anywhere">
								{running.name}
							</p>
							<TrackerSprintReport
								workspaceId={workspaceId}
								sprintId={running.id}
								signals={[project, items, running.version]}
								showCapacity={false}
								reportView
								dates={formatDueRange(running.startDate, running.endDate)}
							/>
						</section>
						<section className="min-w-0">
							<h3 className="mb-2 font-medium text-label text-sm">
								Remaining work
							</h3>
							<BurndownBody
								workspaceId={workspaceId}
								sprintId={running.id}
								sprintName={running.name}
								ended={false}
								signals={[project, items, running.version]}
								reportView
							/>
						</section>
					</div>
				)}
				<TrackerEndedSprints
					reportView
					workspaceId={workspaceId}
					sprints={sprints.sprints}
					estimatesOn={project.timeEstimatesEnabled ?? false}
				/>
			</section>
			<section className="col-span-full min-w-0 rounded-lg border border-line p-5">
				<div className="mb-3 flex items-center justify-between gap-2">
					<h2 className="font-semibold text-strong">Schedule</h2>
					<Link className={linkClass} to="?view=timeline">
						Timeline
					</Link>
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
			<section className="col-span-full min-w-0 rounded-lg bg-subtle p-5">
				{items.length === 0 ? (
					<p className="text-muted">No items in this project yet.</p>
				) : (
					<details className="group/items" key={project.id}>
						<summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 font-medium">
							<span className="text-[1.125rem] text-strong font-semibold">
								Project items ({items.length})
							</span>
							<span className="group-open/items:hidden">Show tasks</span>
							<span className="hidden group-open/items:inline">Hide tasks</span>
						</summary>
						<ul className="mt-3 divide-y divide-line">
							{items.map((item) => (
								<li key={item.id}>
									<Link
										className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-sm px-2 py-3 hover:bg-surface"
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
					</details>
				)}
			</section>
		</section>
	);
}
