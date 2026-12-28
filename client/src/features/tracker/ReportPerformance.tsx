import { Info } from "lucide-react";
import { type ReactNode, useEffect, useId, useState } from "react";
import { api } from "../../api";
import { linkClass } from "../../shared/atomClasses";
import { formatDuration } from "../../shared/formatting";
import { workloadApi } from "../workload";
import { CompletionTrend } from "./CompletionTrend";
import { Chip, Kpi } from "./ReportKpi";
import { reportCard } from "./reportCard";
import { TeamWorkload } from "./TeamWorkload";
import type { TrackerProject, WorkItem } from "./trackerTypes";

/** An info button; its text appears on hover or focus. */
export function InfoTip({
	label,
	children,
}: {
	label: string;
	children: ReactNode;
}) {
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
				aria-label={label}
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
					{children}
				</div>
			)}
		</div>
	);
}
export function MetricHelp() {
	return (
		<InfoTip label="How metrics work">
			<p>
				Both averages cover tasks completed in the last 7 days and include
				waiting time.
			</p>
			<p>Lead time starts when a task is created.</p>
			<p>
				Cycle time begins when work first moves to In progress. Tasks with no
				recorded start are excluded.
			</p>
			<p>In progress is a live count. A dash means no data.</p>
		</InfoTip>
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
	heading: ReactNode;
	workspaceId: number;
	project: TrackerProject;
	items: WorkItem[];
	/** The project progress figure, first in the strip. */
	delivery: ReactNode;
	/** The running sprint's figure, last in the strip. */
	sprint?: ReactNode;
	/** The remaining-work chart of the running sprint. */
	remaining?: ReactNode;
	children?: ReactNode;
};
export function FlowAndWorkload({
	heading,
	workspaceId,
	project,
	items,
	delivery,
	sprint,
	remaining,
	children,
}: Props) {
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
	const loaded = data && data !== "failed" ? data : null;
	return (
		<>
			<div className={`${reportCard} grid gap-4`}>
				{heading}
				<dl className="grid grid-cols-2 gap-x-6 gap-y-5 @min-[54rem]/project:grid-flow-col @min-[54rem]/project:auto-cols-fr">
					{delivery}
					<Metrics
						data={data}
						onRetry={() => {
							setData(null);
							retry((n) => n + 1);
						}}
					/>
					{sprint}
				</dl>
			</div>
			{children}
			{(remaining || loaded) && (
				<div className="grid min-w-0 gap-4 @min-[54rem]/project:grid-flow-col @min-[54rem]/project:auto-cols-fr">
					{remaining && (
						<div className={`${reportCard} flex flex-col`}>{remaining}</div>
					)}
					{loaded && (
						<>
							<div className={`${reportCard} flex flex-col`}>
								<CompletionTrend weeks={loaded.weeks} />
							</div>
							<div className={reportCard}>
								<div className="flex items-center">
									<h2 className="flex min-h-10 items-center">Team workload</h2>
									<InfoTip label="How to read the bars">
										<p>Green is work in progress. Grey is not started.</p>
									</InfoTip>
								</div>
								<div className="mt-1">
									<TeamWorkload
										workspaceId={workspaceId}
										projectId={project.id}
										members={loaded.members}
									/>
								</div>
							</div>
						</>
					)}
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
			<p className="col-span-2 min-w-0 self-center" role="status">
				Loading flow and workload…
			</p>
		);
	if (data === "failed")
		return (
			<div className="col-span-2 min-w-0 self-center" role="alert">
				Couldn’t load flow and workload.{" "}
				<button type="button" className={linkClass} onClick={onRetry}>
					Try again
				</button>
			</div>
		);
	const { week } = data;
	const previous = data.weeks.at(-2);
	const delta = week && previous ? week.throughput - previous.throughput : null;
	return (
		<>
			<Kpi label="Tasks completed" value={week?.throughput ?? "—"}>
				{delta !== null && (
					<>
						<Chip tone={delta > 0 ? "good" : delta < 0 ? "bad" : "flat"}>
							{delta === 0 ? "Same" : `${delta > 0 ? "+" : ""}${delta}`}
						</Chip>
						<span>{delta === 0 ? "as prior week" : "vs prior week"}</span>
					</>
				)}
			</Kpi>
			<Kpi label="Avg. cycle time" value={duration(week?.avgCycleTimeMs)}>
				<span>Lead time {duration(week?.avgLeadTimeMs)}</span>
			</Kpi>
		</>
	);
}
