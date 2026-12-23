import { Activity as ActivityIcon, ArrowRight } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { api } from "../../api";
import {
	buttonPrimaryClass,
	buttonSecondaryClass,
	linkClass,
} from "../../shared/atomClasses";
import EmptyState from "../../shared/EmptyState";
import { formatDuration, formatRelativeTime } from "../../shared/formatting";
import PageHeader from "../../shared/PageHeader";
import { useWorkspace } from "../../shared/WorkspaceContext";
import { AttentionSection, WorkloadSection } from "../workload";
import { useBoard } from "./BoardContext";
import type { MetricsHistoryBucket } from "./boardTypes";
import DashboardKpiCard from "./DashboardKpiCard";
import DashboardTrendCharts from "./DashboardTrendCharts";
import {
	COLORS,
	countDelta,
	durationDelta,
	toChartPoints,
} from "./dashboardMetrics";
import { describeEvent } from "./describeEvent";

const HISTORY_WEEKS = 8;

function SectionHeading({ children }: { children: ReactNode }) {
	return <h2 className="mb-3 font-semibold text-sm text-strong">{children}</h2>;
}

/**
 * Flow dashboard: this week's throughput (hero), lead time, cycle time and WIP,
 * 8-week trends, and the latest board activity.
 */
export default function DashboardView() {
	const { activeWorkspaceId } = useWorkspace();
	return (
		<WorkspaceDashboard
			key={activeWorkspaceId}
			workspaceId={activeWorkspaceId}
		/>
	);
}

function WorkspaceDashboard({ workspaceId }: { workspaceId: number | null }) {
	const { metrics, activity, refreshTick } = useBoard();
	const [history, setHistory] = useState<MetricsHistoryBucket[] | null>(null);
	const [historyError, setHistoryError] = useState(false);
	const [loading, setLoading] = useState(false);
	const [retryCount, setRetryCount] = useState(0);
	const retryFocus = useRef(false);
	const metricsRef = useRef<HTMLElement>(null);

	// biome-ignore lint/correctness/useExhaustiveDependencies: retryCount reruns this request on demand.
	useEffect(() => {
		if (workspaceId === null) return;
		let ignore = false;
		setLoading(true);
		api
			.getMetricsHistory(workspaceId, HISTORY_WEEKS)
			.then(({ weeks }) => {
				if (ignore) return;
				setHistory(weeks);
				setHistoryError(false);
			})
			.catch(() => {
				if (!ignore) setHistoryError(true);
			})
			.finally(() => {
				if (!ignore) setLoading(false);
			});
		return () => {
			ignore = true;
		};
	}, [workspaceId, retryCount]);

	useEffect(() => {
		if (loading || historyError || !retryFocus.current) return;
		retryFocus.current = false;
		if (document.activeElement === document.body) metricsRef.current?.focus();
	}, [loading, historyError]);

	if (history === null && !historyError) {
		return (
			<p role="status" className="p-6 text-sm text-muted">
				Loading dashboard...
			</p>
		);
	}

	const thisWeek = history?.at(-1);
	const lastWeek = history?.at(-2);
	const points = history ? toChartPoints(history) : [];
	const recentActivity = activity.slice(0, 5);
	const wip = metrics?.wipCount ?? thisWeek?.wipCount;
	const previousWip = lastWeek?.wipCount;
	const missingValue = historyError ? "Unavailable" : "No data";

	return (
		<div className="mx-auto max-w-6xl space-y-8 p-6 md:p-8">
			<PageHeader subtitle="This week compared with last week." />

			{historyError && (
				<div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-error-500 bg-error-100 px-4 py-3 text-sm text-error-900">
					<p role="alert">
						Couldn't load metric trends. Check your connection and try again.
					</p>
					<button
						type="button"
						className={`${buttonSecondaryClass} any-pointer-coarse:min-h-11 aria-disabled:cursor-wait`}
						aria-disabled={loading}
						onClick={(event) => {
							if (loading) return;
							retryFocus.current =
								event.currentTarget === document.activeElement;
							setRetryCount((count) => count + 1);
						}}
					>
						{loading ? "Retrying…" : "Retry"}
					</button>
				</div>
			)}

			<section ref={metricsRef} tabIndex={-1} aria-label="This week's metrics">
				<SectionHeading>This week</SectionHeading>
				{wip !== undefined &&
					previousWip !== undefined &&
					wip !== previousWip && (
						<p className="mb-3 text-sm text-label">
							Work in progress {wip > previousWip ? "rose" : "fell"} from{" "}
							{previousWip} to {wip} cards.
						</p>
					)}
				<div className="grid grid-cols-1 gap-4 min-[440px]:grid-cols-2 lg:grid-cols-4">
					<DashboardKpiCard
						label="Throughput"
						value={thisWeek ? `${thisWeek.throughput} done` : missingValue}
						delta={countDelta(thisWeek?.throughput, lastWeek?.throughput, "up")}
						points={points}
						dataKey="throughput"
						color={COLORS.throughput}
						featured
					/>
					<DashboardKpiCard
						label="Lead time"
						value={
							thisWeek?.avgLeadTimeMs == null
								? missingValue
								: formatDuration(thisWeek.avgLeadTimeMs)
						}
						delta={durationDelta(
							thisWeek?.avgLeadTimeMs,
							lastWeek?.avgLeadTimeMs,
						)}
						points={points}
						dataKey="leadDays"
						color={COLORS.leadTime}
					/>
					<DashboardKpiCard
						label="Cycle time"
						value={
							thisWeek?.avgCycleTimeMs == null
								? missingValue
								: formatDuration(thisWeek.avgCycleTimeMs)
						}
						delta={durationDelta(
							thisWeek?.avgCycleTimeMs,
							lastWeek?.avgCycleTimeMs,
						)}
						points={points}
						dataKey="cycleDays"
						color={COLORS.cycleTime}
					/>
					<DashboardKpiCard
						label="Work in progress"
						value={wip === undefined ? missingValue : String(wip)}
						delta={countDelta(wip, previousWip, "neutral")}
						points={points}
						dataKey="wip"
						color={COLORS.wip}
					/>
				</div>
			</section>

			{workspaceId !== null && (
				<AttentionSection workspaceId={workspaceId} refreshKey={refreshTick} />
			)}

			{!historyError && (
				<section>
					<SectionHeading>8-week trends</SectionHeading>
					{points.length > 0 ? (
						<DashboardTrendCharts points={points} />
					) : (
						<p className="text-sm text-muted">
							No weekly metrics have been recorded yet.
						</p>
					)}
				</section>
			)}

			{workspaceId !== null && <WorkloadSection workspaceId={workspaceId} />}

			{/* Drill-down: latest changes behind the numbers (secondary). */}
			<section>
				<div className="mb-3 flex items-center justify-between">
					<SectionHeading>Recent activity</SectionHeading>
					{recentActivity.length > 0 && (
						<Link
							to="/activity"
							className={`inline-flex items-center gap-1 text-sm ${linkClass}`}
						>
							View all
							<ArrowRight size={14} aria-hidden />
						</Link>
					)}
				</div>
				<div className="rounded-lg border border-line bg-surface shadow-md">
					{recentActivity.length === 0 ? (
						<EmptyState
							className="px-6 py-10"
							icon={ActivityIcon}
							title="No activity yet"
							description="As your team adds and moves cards, the latest changes will show up here."
							action={
								<Link to="/board" className={buttonPrimaryClass}>
									Go to board
									<ArrowRight size={14} aria-hidden />
								</Link>
							}
						/>
					) : (
						<ol>
							{recentActivity.map((e) => (
								<li
									key={e.id}
									className="flex items-baseline justify-between gap-3 border-b border-subtle px-4 py-2.5 last:border-b-0"
								>
									<p className="min-w-0 truncate text-sm text-strong">
										<span className="font-medium text-body">
											{e.actor?.displayName ?? "Someone"}
										</span>{" "}
										{describeEvent(e)}
									</p>
									<span className="shrink-0 text-xs text-muted">
										{formatRelativeTime(e.createdAt)}
									</span>
								</li>
							))}
						</ol>
					)}
				</div>
			</section>
		</div>
	);
}
