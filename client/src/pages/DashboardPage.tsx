import {
	Activity as ActivityIcon,
	ArrowRight,
	LayoutDashboard,
} from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { Link } from "react-router";
import { api } from "../api";
import {
	COLORS,
	countDelta,
	DashboardTrendCharts,
	durationDelta,
	DashboardKpiCard as KpiCard,
	toChartPoints,
	useBoard,
} from "../features/board";
import { linkClass } from "../shared/atomClasses";
import EmptyState from "../shared/EmptyState";
import PageHeader from "../shared/PageHeader";
import { useWorkspace } from "../shared/WorkspaceContext";
import type { MetricsHistoryBucket } from "../types";
import { formatDuration, formatRelativeTime } from "../types";
import { describeEvent } from "./ActivityPage";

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
			<span className={`h-3.5 w-1 rounded-full ${tick}`} aria-hidden />
			<h2 className="text-sm font-semibold tracking-tight text-neutral-900">
				{children}
			</h2>
		</div>
	);
}

export default function DashboardPage() {
	const { metrics, activity } = useBoard();
	const { activeWorkspaceId } = useWorkspace();
	const [history, setHistory] = useState<MetricsHistoryBucket[] | null>(null);
	const [historyError, setHistoryError] = useState(false);

	// refreshTick bumps on every board change (SSE), keeping trends current.
	useEffect(() => {
		if (activeWorkspaceId === null) return;
		api
			.getMetricsHistory(activeWorkspaceId, HISTORY_WEEKS)
			.then(({ weeks }) => {
				setHistory(weeks);
				setHistoryError(false);
			})
			.catch(() => setHistoryError(true));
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
					<span className="rounded-md border border-neutral-200 bg-white px-2.5 py-1 text-xs font-medium text-neutral-600">
						Last 8 weeks
					</span>
				}
			/>

			{historyError && (
				<div className="rounded-md border border-error-500 bg-error-100 px-4 py-3 text-sm text-error-900">
					Couldn't load metric trends. Check your connection and try again.
				</div>
			)}

			{/* At-a-glance KPIs — throughput leads as the featured metric. */}
			<section>
				<SectionHeading tick="bg-primary-500">This week</SectionHeading>
				<div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
					<KpiCard
						label="Throughput"
						value={`${thisWeek?.throughput ?? 0} done`}
						delta={countDelta(thisWeek?.throughput, lastWeek?.throughput, "up")}
						points={points}
						dataKey="throughput"
						color={COLORS.throughput}
						featured
					/>
					<KpiCard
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
					<KpiCard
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
					<KpiCard
						label="Work in progress"
						value={String(metrics?.wipCount ?? thisWeek?.wipCount ?? 0)}
						delta={countDelta(
							thisWeek?.wipCount,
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
				<div className="rounded-xl border border-neutral-200 bg-white">
					{recentActivity.length === 0 ? (
						<EmptyState
							className="px-6 py-10"
							icon={ActivityIcon}
							title="No activity yet"
							description="As your team adds and moves cards, the latest changes will show up here."
							action={
								<Link
									to="/board"
									className="inline-flex items-center gap-1.5 bg-ink px-4 py-2 text-sm text-white rounded-full font-semibold shadow-sm transition-[background-color,box-shadow,translate] hover:bg-neutral-900 hover:shadow-md hover:-translate-y-px motion-reduce:transition-none motion-reduce:hover:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
								>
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
