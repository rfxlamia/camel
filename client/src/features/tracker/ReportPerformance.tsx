import { Activity, CircleCheck, Clock, Info, Timer } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { api } from "../../api";
import { linkClass } from "../../shared/atomClasses";
import { formatDuration } from "../../shared/formatting";
import { workloadApi } from "../workload";
import { CompletionTrend } from "./CompletionTrend";
import { TeamWorkload } from "./TeamWorkload";
import type { TrackerProject, WorkItem } from "./trackerTypes";

function MetricHelp() {
	const id = useId();
	const [open, setOpen] = useState(false);
	return (
		<div
			className="relative ml-auto"
			onMouseEnter={() => setOpen(true)}
			onMouseLeave={(e) => {
				if (!e.currentTarget.contains(document.activeElement)) setOpen(false);
			}}
		>
			<button
				type="button"
				aria-label="How metrics work"
				aria-describedby={open ? id : undefined}
				onFocus={() => setOpen(true)}
				onBlur={() => setOpen(false)}
				onClick={(e) => {
					e.currentTarget.focus();
					setOpen(true);
				}}
				onKeyDown={(e) => {
					if (e.key === "Escape") setOpen(false);
				}}
				className="grid size-8 cursor-help place-items-center rounded-sm text-label hover:bg-surface focus-visible:outline-focus"
			>
				<Info aria-hidden size={18} />
			</button>
			{open && (
				<div
					role="tooltip"
					id={id}
					className="absolute right-0 top-full z-20 w-64 max-w-[65vw] space-y-2 rounded-md border border-line bg-elevated p-3 text-sm text-content shadow-md"
				>
					<p>
						Both averages cover tasks completed in the last 7 days and include
						waiting time.
					</p>
					<p>Time to complete starts when a task is created.</p>
					<p>
						Time after starting begins when work first moves to In progress.
						Tasks with no recorded start are excluded.
					</p>
					<p>In progress is a live count. A dash means no data.</p>
				</div>
			)}
		</div>
	);
}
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
	const previous = data.weeks.at(-2);
	const delta = week && previous ? week.throughput - previous.throughput : null;
	return (
		<>
			<section className="min-w-0 rounded-lg bg-surface p-5 shadow-md">
				<div className="mb-4 flex flex-wrap items-center justify-between gap-2">
					<h2>
						Performance{" "}
						<span className="ml-2 text-sm font-normal text-neutral-700">
							Last 7 days
						</span>
					</h2>
					<MetricHelp />
				</div>
				<dl className="grid grid-cols-2 gap-x-4 gap-y-5 @min-[50rem]/project:grid-cols-4">
					{(
						[
							[
								"Tasks completed",
								week?.throughput,
								CircleCheck,
								"bg-cat-mint-100 text-cat-mint-700",
							],
							[
								"Avg. time to complete",
								duration(week?.avgLeadTimeMs),
								Clock,
								"bg-cat-peach-100 text-cat-peach-700",
							],
							[
								"Avg. time after starting",
								duration(week?.avgCycleTimeMs),
								Timer,
								"bg-cat-sky-100 text-cat-sky-700",
							],
							[
								"In progress now",
								wip,
								Activity,
								"bg-cat-lavender-100 text-cat-lavender-700",
							],
						] as const
					).map(([label, value, Icon, tone]) => (
						<div
							key={label}
							className="row-span-3 grid min-w-0 grid-rows-subgrid gap-y-0"
						>
							<dt className="text-sm text-label">
								<Icon
									aria-hidden
									size={30}
									className={`mb-2 rounded-sm p-1.5 ${tone}`}
								/>
								{label}
							</dt>
							<dd className="mt-1 text-[2rem] font-semibold leading-10 tracking-tight tabular-nums wrap-anywhere">
								{value ?? "—"}
							</dd>
							{label === "Tasks completed" && delta !== null && (
								<dd className="mt-1 text-sm text-label">
									{delta === 0
										? "Same as prior week"
										: `${Math.abs(delta)} ${delta > 0 ? "more" : "fewer"} than prior week`}
								</dd>
							)}
						</div>
					))}
				</dl>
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
