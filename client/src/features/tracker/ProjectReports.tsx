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
import TrackerProgressBar from "./TrackerProgressBar";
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
	const hasHistory = sprints.sprints.some((s) => s.state === "ended");
	return (
		<section
			aria-label="Project reports"
			className="col-span-full grid min-w-0 grid-cols-1 items-start gap-6 px-4 pt-4 pb-8 text-content text-sm md:px-6 @min-[54rem]/project:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] @min-[54rem]/project:gap-x-8 [&>section>div>h2]:text-[1.125rem] [&>section>h2]:text-[1.125rem] [&_h2]:font-semibold"
		>
			<FlowAndWorkload
				items={items}
				key={project.id}
				workspaceId={workspaceId}
				project={project}
			/>
			<section className="col-span-full min-w-0 border-t border-line pt-5">
				<div className="mb-3 flex items-center justify-between gap-2">
					<h2 className="font-semibold text-strong">Delivery</h2>
					{(project.sprintsEnabled || hasHistory) && (
						<Link className={linkClass} to="?view=planning">
							Planning
						</Link>
					)}
				</div>
				<TrackerProgressBar rollup={rollup(items)} />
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
						className="mt-6 grid min-w-0 grid-cols-1 gap-6 @min-[54rem]/project:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] @min-[54rem]/project:gap-8"
					>
						<section className="min-w-0">
							<h3 className="mb-3 font-semibold text-strong text-[1.125rem]">
								Current sprint
							</h3>
							<p className="font-semibold text-base wrap-anywhere">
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
							<h3 className="mb-3 font-semibold text-strong text-[1.125rem]">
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
			<section className="col-span-full min-w-0 border-t border-line pt-5">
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
						<div key={label} className="flex items-baseline gap-2">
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
			<section className="col-span-full min-w-0 border-t border-line pt-5">
				{items.length === 0 ? (
					<p className="text-muted">No items in this project yet.</p>
				) : (
					<details key={project.id}>
						<summary className="w-fit cursor-pointer font-semibold text-strong text-[1.125rem]">
							Project items ({items.length})
						</summary>
						<ul className="mt-3 divide-y divide-line">
							{items.map((item) => (
								<li key={item.id}>
									<Link
										className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 hover:bg-subtle"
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
