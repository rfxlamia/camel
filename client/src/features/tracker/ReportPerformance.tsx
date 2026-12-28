import { useEffect, useState } from "react";
import { api } from "../../api";
import { linkClass } from "../../shared/atomClasses";
import { formatDuration } from "../../shared/formatting";
import { workloadApi } from "../workload";
import { CompletionTrend } from "./CompletionTrend";
import { TeamWorkload } from "./TeamWorkload";
import type { TrackerProject, WorkItem } from "./trackerTypes";

function duration(ms: number | null | undefined) {
	if (ms == null) return "—";
	return ms === 0 ? "0m" : formatDuration(ms);
}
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
	return {
		weeks: history.weeks,
		week,
		wip: metrics.wipCount ?? week?.wipCount,
		members: members.sort((a, b) => b.open - a.open),
	};
}
type Props = {
	workspaceId: number;
	project: TrackerProject;
	items: WorkItem[];
};
export function FlowAndWorkload({ workspaceId, project, items }: Props) {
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
	if (!data)
		return (
			<p className="min-w-0" role="status">
				Loading flow and workload…
			</p>
		);
	if (data === "failed")
		return (
			<div className="min-w-0" role="alert">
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
			<section className="min-w-0 rounded-lg bg-subtle p-5">
				<div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
					<h2>
						Performance{" "}
						<span className="ml-2 text-sm font-normal text-neutral-700">
							Last 7 days
						</span>
					</h2>
				</div>
				<dl className="grid grid-cols-2 gap-x-4 gap-y-5 @min-[50rem]/project:grid-cols-4">
					{(
						[
							["Tasks completed", week?.throughput, "Throughput"],
							[
								"Avg. time to complete",
								duration(week?.avgLeadTimeMs),
								"Lead time · Created to completed",
							],
							[
								"Avg. time after starting",
								duration(week?.avgCycleTimeMs),
								"Cycle time · First started to completed",
							],
							["In progress now", wip, "Work in progress (WIP)"],
						] as const
					).map(([label, value, hint]) => (
						<div key={label} className="flex min-w-0 flex-col">
							<dt
								title={hint}
								className="mb-auto text-sm font-medium text-neutral-700"
							>
								{label}
							</dt>
							<dd className="mt-1 text-[2rem] font-semibold leading-10 tracking-tight tabular-nums wrap-anywhere">
								{value ?? "—"}
							</dd>
						</div>
					))}
				</dl>
				<details className="mt-3 text-sm text-neutral-700">
					<summary className="cursor-pointer hover:text-content">
						How metrics work
					</summary>
					<div className="mt-2 max-w-prose space-y-2 leading-6">
						<p>
							Completed tasks cover the last 7 days. In progress is a live
							count.
						</p>
						<p>
							Lead time runs from creation to completion. Cycle time runs from
							the first move to In progress until completion and excludes tasks
							with no recorded start.
						</p>
						<p>Both include waiting time. A dash means no data.</p>
					</div>
				</details>
			</section>
			<div className="col-span-full grid min-w-0 grid-cols-1 gap-4 @min-[54rem]/project:grid-cols-2">
				<CompletionTrend weeks={data.weeks} />
				<TeamWorkload
					workspaceId={workspaceId}
					projectId={project.id}
					members={members}
				/>
			</div>
		</>
	);
}
