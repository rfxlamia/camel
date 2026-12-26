import { useEffect, useState } from "react";
import { Link } from "react-router";
import { api } from "../../api";
import { linkClass } from "../../shared/atomClasses";
import { formatDuration } from "../../shared/formatting";
import { useWorkspace } from "../../shared/WorkspaceContext";
import { workItemSourcePath } from "../../shared/workItemPath";
import { workloadApi } from "../workload";
import type { TrackerProject, WorkItem } from "./trackerTypes";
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
function FlowAndWorkload({
	workspaceId,
	project,
}: Pick<Props, "workspaceId" | "project">) {
	const [data, setData] = useState<
		Awaited<ReturnType<typeof figures>> | "failed" | null
	>(null);
	const [attempt, retry] = useState(0);
	// biome-ignore lint/correctness/useExhaustiveDependencies: reload with each project snapshot and explicit retry.
	useEffect(() => {
		let ignore = false;
		setData(null);
		figures(workspaceId, project.id).then(
			(result) => {
				if (!ignore) setData(result);
			},
			() => {
				if (!ignore) setData("failed");
			},
		);
		return () => {
			ignore = true;
		};
	}, [workspaceId, project, attempt]);
	if (!data) return <p role="status">Loading flow and workload…</p>;
	if (data === "failed")
		return (
			<div role="alert">
				Couldn’t load flow and workload.{" "}
				<button
					type="button"
					className={linkClass}
					onClick={() => retry((n) => n + 1)}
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
}: {
	data: Pick<TrackerProjectData, "project" | "projectItems">;
}) {
	const { activeWorkspaceId: workspaceId } = useWorkspace();
	const { project, projectItems: items } = data;
	if (!project || workspaceId === null) return null;
	return (
		<section
			aria-label="Project reports"
			className="col-span-full flex min-w-0 flex-col gap-6 px-4 pb-8 text-content text-sm md:px-6"
		>
			<FlowAndWorkload
				key={project.id}
				workspaceId={workspaceId}
				project={project}
			/>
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
									to={workItemSourcePath(item)}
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
