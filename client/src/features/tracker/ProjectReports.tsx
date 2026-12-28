import { Link } from "react-router";
import { linkClass } from "../../shared/atomClasses";
import { formatDueRange } from "../../shared/boardViewUtils";
import { taskPath, useTaskLink } from "../../shared/taskLink";
import { rollup } from "../../shared/trackerRollup";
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
				<p className="mb-3">
					{formatDueRange(project.startDate, project.endDate) ??
						"No project dates set."}
				</p>
				<div className="-mx-4 md:-mx-6">
					<TrackerBaselines
						key={project.id}
						workspaceId={workspaceId}
						project={project}
						itemsByPhase={data.itemsByPhase}
						onReload={data.loadData}
					/>
				</div>
			</section>
			<section className="col-span-full border-t border-line pt-5">
				<h2 className="mb-3 font-semibold text-strong">Project items</h2>
				{items.length === 0 ? (
					<p className="text-muted">No items in this project yet.</p>
				) : (
					<ul className="divide-y divide-line">
						{items.map((item) => (
							<li
								key={item.id}
								className="flex flex-wrap justify-between gap-2 py-2"
							>
								<Link
									className={`${linkClass} wrap-anywhere`}
									{...taskLink(taskPath(item.key))}
								>
									{item.key} {item.title}
								</Link>
								<span className="text-muted">
									{item.assignees
										.map((person) => person.displayName)
										.join(", ")}{" "}
									{item.status.name}
								</span>
							</li>
						))}
					</ul>
				)}
			</section>
		</section>
	);
}
