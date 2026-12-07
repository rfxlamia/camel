import {
	Activity as ActivityIcon,
	ArrowRight,
	LayoutDashboard,
} from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { Link } from "react-router";
import { api } from "../../api";
import {
	buttonPrimaryClass,
	linkClass,
	tagClass,
} from "../../shared/atomClasses";
import EmptyState from "../../shared/EmptyState";
import { formatDuration, formatRelativeTime } from "../../shared/formatting";
import PageHeader from "../../shared/PageHeader";
import { useWorkspace } from "../../shared/WorkspaceContext";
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

function SectionHeading({
	tick,
	children,
}: {
	tick: string;
	children: ReactNode;
}) {
	return (
		<div className="mb-3 flex items-center gap-2">
			<span className={`h-2 w-2 rounded-full ${tick}`} aria-hidden />
			<h2 className="font-bold text-[10px] text-neutral-600 uppercase tracking-[0.08em]">
				{children}
			</h2>
		</div>
	);
}

/**
 * Flow dashboard: this week's throughput (hero), lead time, cycle time and WIP,
 * 8-week trends, and the latest board activity.
 */
export default function DashboardView() {
	const { metrics, activity } = useBoard();
	const { activeWorkspaceId } = useWorkspace();
	const [history, setHistory] = useState<MetricsHistoryBucket[] | null>(null);
	const [historyError, setHistoryError] = useState(false);

	// refreshTick bumps on every board change (SSE), keeping trends current.
	useEffect(() => {
		if (activeWorkspaceId === null) return;
		// Drop the previous workspace's trends and ignore its late responses.
		let ignore = false;
		setHistory(null);
		setHistoryError(false);
		api
			.getMetricsHistory(activeWorkspaceId, HISTORY_WEEKS)
			.then(({ weeks }) => {
				if (ignore) return;
				setHistory(weeks);
				setHistoryError(false);
			})
			.catch(() => {
				if (!ignore) setHistoryError(true);
			});
		return () => {
			ignore = true;
		};
	}, [activeWorkspaceId]);

	if (history === null && !historyError) {
		return <p className="p-6 text-sm text-neutral-500">Loading dashboard...</p>;
	}

	const thisWeek = history?.at(-1);
	const lastWeek = history?.at(-2);
	const points = history ? toChartPoints(history) : [];
	const recentActivity = activity.slice(0, 5);

	return (
		<div className="mx-auto max-w-6xl space-y-8 p-6 md:p-8">
			<PageHeader
				icon={LayoutDashboard}
				title="Dashboard"
				subtitle="How work is flowing — this week compared with last."
				actions={
					<span
						className={`${tagClass} border border-neutral-200 bg-white text-neutral-700`}
					>
						Last 8 weeks
					</span>
				}
			/>

			{historyError && (
				<div
					className="rounded-md border border-error-500 bg-error-100 px-4 py-3 text-sm text-error-900"
					role="alert"
				>
					Couldn't load metric trends. Check your connection and try again.
				</div>
			)}

			{/* At-a-glance KPIs — throughput leads as the featured metric. */}
			<section>
				<SectionHeading tick="bg-primary-500">This week</SectionHeading>
				<div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
					<DashboardKpiCard
						label="Throughput"
						value={`${thisWeek?.throughput ?? 0} done`}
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
								? "—"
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
								? "—"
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
						value={String(metrics?.wipCount ?? thisWeek?.wipCount ?? 0)}
						delta={countDelta(
							metrics?.wipCount ?? thisWeek?.wipCount,
							lastWeek?.wipCount,
							"neutral",
						)}
						points={points}
						dataKey="wip"
						color={COLORS.wip}
					/>
				</div>
			</section>

			{/* Trends over the last 8 weeks. */}
			<section>
				<SectionHeading tick="bg-accent-500">8-week trends</SectionHeading>
				<DashboardTrendCharts points={points} />
			</section>

			{/* Drill-down: latest changes behind the numbers (secondary). */}
			<section>
				<div className="mb-3 flex items-center justify-between">
					<SectionHeading tick="bg-neutral-300">Recent activity</SectionHeading>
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
				<div className="rounded-lg border border-neutral-200 bg-white shadow-md">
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
									className="flex items-baseline justify-between gap-3 border-b border-neutral-100 px-4 py-2.5 last:border-b-0"
								>
									<p className="min-w-0 truncate text-sm text-neutral-800">
										<span className="font-medium text-neutral-900">
											{e.actor?.displayName ?? "Someone"}
										</span>{" "}
										{describeEvent(e)}
									</p>
									<span className="shrink-0 text-xs text-neutral-500">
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
