import { Info } from "lucide-react";
import { type ReactNode, useEffect, useId, useState } from "react";
import { api } from "../../api";
import { linkClass } from "../../shared/atomClasses";
import { formatDuration } from "../../shared/formatting";
import { workloadApi } from "../workload";
import { CompletionTrend } from "./CompletionTrend";
import { TeamWorkload } from "./TeamWorkload";
import type { TrackerProject, WorkItem } from "./trackerTypes";

export function MetricHelp() {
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
					<p>Lead time starts when a task is created.</p>
					<p>
						Cycle time begins when work first moves to In progress. Tasks with
						no recorded start are excluded.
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
	delivery: ReactNode;
	children: ReactNode;
};
export function FlowAndWorkload({
	workspaceId,
	project,
	items,
	delivery,
	children,
}: Props) {
	const [data, setData] = useState<
		Awaited<ReturnType<typeof figures>> | "failed" | null
	>(null);
	const [team, setTeam] = useState(false);
	const tabsId = useId();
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
	return (
		<>
			<div className="grid min-w-0 gap-x-4 gap-y-4 @min-[54rem]/project:gap-y-0 @min-[54rem]/project:grid-cols-5">
				{delivery}
				<Metrics
					data={data}
					onRetry={() => {
						setData(null);
						retry((n) => n + 1);
					}}
				/>
			</div>
			{children}
			{data && data !== "failed" && (
				<div className="min-w-0">
					<div
						role="tablist"
						aria-label="Project analysis"
						className="mb-4 flex gap-6 border-b border-line"
					>
						{["Completion trend", "Team workload"].map((title, i) => (
							<button
								key={title}
								role="tab"
								type="button"
								id={tabsId + i}
								aria-controls={tabsId + "panel" + i}
								aria-selected={team === (i === 1)}
								tabIndex={team === (i === 1) ? 0 : -1}
								onClick={() => setTeam(i === 1)}
								onKeyDown={(e) => {
									if (
										!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)
									)
										return;
									e.preventDefault();
									const next =
										e.key === "Home" ? 0 : e.key === "End" ? 1 : 1 - i;
									setTeam(next === 1);
									document.getElementById(tabsId + next)?.focus();
								}}
								className="cursor-pointer border-b-2 border-transparent pb-3 text-[18px] font-semibold text-muted hover:text-content aria-selected:text-strong aria-selected:border-primary-600"
							>
								{title}
							</button>
						))}
					</div>
					<div
						role="tabpanel"
						id={tabsId + "panel0"}
						aria-labelledby={tabsId + 0}
						hidden={team}
					>
						<CompletionTrend weeks={data.weeks} />
					</div>
					<div
						role="tabpanel"
						id={tabsId + "panel1"}
						aria-labelledby={tabsId + 1}
						hidden={!team}
					>
						{team && (
							<TeamWorkload
								workspaceId={workspaceId}
								projectId={project.id}
								members={data.members}
							/>
						)}
					</div>
				</div>
			)}
		</>
	);
}
function Metrics({
	data,
	onRetry,
}: {
	data: Awaited<ReturnType<typeof figures>> | "failed" | null;
	onRetry: () => void;
}) {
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
				<button type="button" className={linkClass} onClick={onRetry}>
					Try again
				</button>
			</div>
		);
	const { week, wip } = data;
	const previous = data.weeks.at(-2);
	const delta = week && previous ? week.throughput - previous.throughput : null;
	return (
		<dl className="grid grid-cols-2 gap-4 @min-[54rem]/project:row-span-3 @min-[54rem]/project:grid-rows-subgrid @min-[54rem]/project:gap-y-0 @min-[54rem]/project:col-span-4 @min-[54rem]/project:grid-cols-4">
			{(
				[
					["Tasks completed", week?.throughput, "Last 7 days"],
					["Avg. lead time", duration(week?.avgLeadTimeMs), "From creation"],
					[
						"Avg. cycle time",
						duration(week?.avgCycleTimeMs),
						"From first start",
					],
					["In progress now", wip, null],
				] as const
			).map(([label, value, note]) => (
				<div
					key={label}
					className="row-span-3 grid min-w-0 grid-rows-subgrid gap-y-0"
				>
					<dt className="text-sm text-label">{label}</dt>
					<dd className="mt-1 text-[32px] font-semibold leading-10 tracking-tight tabular-nums wrap-anywhere">
						{value ?? "—"}
					</dd>
					{note && (
						<dd className="mt-1 text-sm text-label">
							{label === "Tasks completed" && delta !== null ? (
								<>
									<span>{note}</span>{" "}
									<span className="block">
										{delta === 0
											? "Same as prior week"
											: `${delta > 0 ? "+" : ""}${delta} vs prior week`}
									</span>
								</>
							) : (
								note
							)}
						</dd>
					)}
				</div>
			))}
		</dl>
	);
}
