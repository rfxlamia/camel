import { useEffect, useState } from "react";
import { Link } from "react-router";
import { api } from "../../api";
import { linkClass } from "../../shared/atomClasses";
import { formatDueRange } from "../../shared/boardViewUtils";
import { formatDuration } from "../../shared/formatting";
import { taskPath, useTaskLink } from "../../shared/taskLink";
import { rollup } from "../../shared/trackerRollup";
import { useWorkspace } from "../../shared/WorkspaceContext";
import { workloadApi } from "../workload";
import { TrackerBaselines } from "./TrackerBaselines";
import { TrackerEndedSprints } from "./TrackerEndedSprints";
import TrackerProgressBar from "./TrackerProgressBar";
import { TrackerRunningSprintFigures } from "./TrackerRunningSprintFigures";
import type { TrackerProject, WorkItem } from "./trackerTypes";
import type { useProjectSprints } from "./useProjectSprints";
import type { TrackerProjectData } from "./useTrackerProjectData";

async function figures(workspaceId: number, projectId: number) {
	const [metrics, history, workload] = await Promise.all([
		api.getMetrics(workspaceId, projectId),
		api.getMetricsHistory(workspaceId, 8, projectId),
		workloadApi.get(workspaceId),
	]);
	const week = history.weeks.at(-1);
	const members = workload.members.flatMap((member) => {
		const bucket = member.projects.find((row) => row.projectId === projectId);
		return bucket && bucket.open
			? [
					{
						id: member.userId,
						name: member.displayName,
						open: bucket.open,
						inProgress: bucket.inProgress,
					},
				]
			: [];
	});
	return { week, wip: metrics.wipCount ?? week?.wipCount, members };
}
type Props = {
	workspaceId: number;
	project: TrackerProject;
	items: WorkItem[];
};
function FlowAndWorkload({ workspaceId, project, items }: Props) {
	const [data, setData] = useState<
		Awaited<ReturnType<typeof figures>> | "failed" | null
	>(null);
	const [attempt, retry] = useState(0);
	// biome-ignore lint/correctness/useExhaustiveDependencies: reload with each project or item snapshot and explicit retry.
	useEffect(() => {
		let ignore = false;
		figures(workspaceId, project.id).then(
			(result) => {
				if (!ignore) setData(result);
			},
			() => {
				// What is shown stays, and with it the scroll position.
				if (!ignore) setData((shown) => shown ?? "failed");
			},
		);
		return () => {
			ignore = true;
		};
	}, [workspaceId, project, items, attempt]);
	if (!data) return <p role="status">Loading flow and workload…</p>;
	if (data === "failed")
		return (
			<div role="alert">
				Couldn’t load flow and workload.{" "}
				<button
					type="button"
					className={linkClass}
					onClick={() => {
						setData(null);
						retry((n) => n + 1);
					}}
				>
					Try again
				</button>
			</div>
		);
	const { week, wip, members } = data;
	return (
		<>
			<section>
				<h2 className="mb-3 font-semibold text-strong">Flow · This week</h2>
				<dl className="grid grid-cols-2 gap-4 rounded-lg bg-subtle p-4 md:grid-cols-4">
					{[
						["Throughput", week ? `${week.throughput} done` : "—"],
						[
							"Lead time",
							week?.avgLeadTimeMs == null
								? "—"
								: formatDuration(week.avgLeadTimeMs),
						],
						[
							"Cycle time",
							week?.avgCycleTimeMs == null
								? "—"
								: formatDuration(week.avgCycleTimeMs),
						],
						["Current WIP", `${wip} in progress`],
					].map(([label, value]) => (
						<div key={label}>
							<dt className="text-muted text-xs">{label}</dt>
							<dd className="mt-1 font-semibold text-lg text-strong tabular-nums">
								{value}
							</dd>
						</div>
					))}
				</dl>
			</section>
			<section>
				<h2 className="mb-2 font-semibold text-strong">Workload</h2>
				{members.length === 0 ? (
					<p className="text-muted">No assigned open items.</p>
				) : (
					<ul>
						{members.map((m) => (
							<li
								key={m.id}
								className="flex flex-wrap justify-between gap-2 py-1"
							>
								<span className="wrap-anywhere">{m.name}</span>
								<span className="tabular-nums">
									{m.open} open · {m.inProgress} in progress
								</span>
							</li>
						))}
					</ul>
				)}
			</section>
		</>
	);
}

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
			className="col-span-full flex min-w-0 flex-col gap-6 px-4 pb-8 text-content text-sm md:px-6"
		>
			<FlowAndWorkload
				items={items}
				key={project.id}
				workspaceId={workspaceId}
				project={project}
			/>
			<section className="min-w-0">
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
						className="mt-4 rounded-lg border border-line p-4"
					>
						<h3 className="font-semibold wrap-anywhere">{running.name}</h3>
						<TrackerRunningSprintFigures
							workspaceId={workspaceId}
							sprint={running}
							signals={[project, items, running.version]}
							showCapacity={false}
						/>
					</div>
				)}
				<TrackerEndedSprints
					workspaceId={workspaceId}
					sprints={sprints.sprints}
					estimatesOn={project.timeEstimatesEnabled ?? false}
				/>
			</section>
			<section className="min-w-0">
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
			<section>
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
