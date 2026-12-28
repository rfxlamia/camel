import { useEffect, useState } from "react";
import { api } from "../../api";
import { linkClass } from "../../shared/atomClasses";
import { formatDuration } from "../../shared/formatting";
import { workloadApi } from "../workload";
import { CompletionTrend } from "./CompletionTrend";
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
		members,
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
			<p className="col-span-full" role="status">
				Loading flow and workload…
			</p>
		);
	if (data === "failed")
		return (
			<div className="col-span-full" role="alert">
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
			<section className="col-span-full border-b border-line pb-6">
				<div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
					<h2>
						Performance{" "}
						<span className="ml-2 text-sm font-normal text-neutral-700">
							Last 7 days
						</span>
					</h2>
					<details className="text-sm text-neutral-700 open:basis-full">
						<summary className="cursor-pointer hover:text-content">
							How metrics work
						</summary>
						<div className="mt-2 space-y-1 leading-6">
							<p>
								Throughput counts tasks completed in the last 7 days. Work in
								progress (WIP) counts tasks in progress right now.
							</p>
							<p>
								Lead time runs from creation to completion. Cycle time runs from
								the first move to In progress until completion. Tasks without a
								recorded start are excluded from cycle time.
							</p>
							<p>
								Both averages measure elapsed time, including waiting. A dash
								means no data is available.
							</p>
						</div>
					</details>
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
						<div
							key={label}
							className="flex min-w-0 flex-col @min-[50rem]/project:last:border-l @min-[50rem]/project:last:border-line @min-[50rem]/project:last:pl-6"
						>
							<dt
								title={hint}
								className="mb-auto text-sm font-medium text-neutral-700"
							>
								{label}
							</dt>
							<dd className="mt-1 text-[1.75rem] font-semibold leading-9 tabular-nums">
								{value ?? "—"}
							</dd>
						</div>
					))}
				</dl>
			</section>
			<CompletionTrend weeks={data.weeks} />
			<section className="min-w-0 @min-[54rem]/project:border-l @min-[54rem]/project:border-line @min-[54rem]/project:pl-8">
				<h2 className="mb-3">Team workload</h2>
				{members.length === 0 ? (
					<p className="text-muted">No assigned open items.</p>
				) : (
					<ul>
						{members.map((m) => (
							<li
								key={m.id}
								className="flex flex-wrap justify-between gap-2 py-2"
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
