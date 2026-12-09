import type { ReactNode } from "react";
import {
	Area,
	AreaChart,
	Bar,
	BarChart,
	CartesianGrid,
	Line,
	LineChart,
	ResponsiveContainer,
	Tooltip,
	XAxis,
	YAxis,
} from "recharts";
import { AXIS_TICK, type ChartPoint, COLORS } from "./dashboardMetrics";

/** Brief surface for chart tooltips: white, md radius, neutral border, shadow-md. */
const TOOLTIP_STYLE = {
	borderRadius: 12,
	border: `1px solid ${COLORS.grid}`,
	boxShadow:
		"0 2px 4px oklch(22% 0.025 285 / 0.05), 0 8px 20px oklch(22% 0.025 285 / 0.08)",
	fontFamily: "inherit",
	fontSize: 13,
};

function ChartCard({
	title,
	emptyMessage,
	children,
}: {
	title: string;
	emptyMessage?: string;
	children: ReactNode;
}) {
	return (
		<section className="rounded-lg border border-neutral-200 bg-white p-5 shadow-md">
			<h3 className="font-semibold text-[13px] text-neutral-700">{title}</h3>
			{emptyMessage ? (
				<p className="mt-2 text-sm text-neutral-600">{emptyMessage}</p>
			) : (
				<div className="mt-3 h-52 min-h-[200px]">{children}</div>
			)}
		</section>
	);
}

/** The four 8-week trend charts: throughput, lead time, cycle time, WIP. */
export default function DashboardTrendCharts({
	points,
}: {
	points: ChartPoint[];
}) {
	return (
		<div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
			<ChartCard
				title="Throughput per week"
				emptyMessage={
					points.every((point) => point.throughput === 0)
						? "No cards were completed in this period."
						: undefined
				}
			>
				<ResponsiveContainer width="100%" height="100%" minWidth={0}>
					<BarChart
						data={points}
						margin={{ top: 5, right: 5, left: -20, bottom: 0 }}
					>
						<CartesianGrid stroke={COLORS.grid} vertical={false} />
						<XAxis dataKey="week" tick={AXIS_TICK} tickLine={false} />
						<YAxis
							tick={AXIS_TICK}
							tickLine={false}
							axisLine={false}
							allowDecimals={false}
						/>
						<Tooltip
							contentStyle={TOOLTIP_STYLE}
							formatter={(v) => [`${v} cards`, "Done"]}
						/>
						<Bar
							dataKey="throughput"
							fill={COLORS.throughput}
							radius={[4, 4, 0, 0]}
						/>
					</BarChart>
				</ResponsiveContainer>
			</ChartCard>

			<ChartCard
				title="Lead time trend"
				emptyMessage={
					points.every((point) => point.leadDays === null)
						? "No lead times were recorded in this period."
						: undefined
				}
			>
				<ResponsiveContainer width="100%" height="100%" minWidth={0}>
					<LineChart
						data={points}
						margin={{ top: 5, right: 5, left: -20, bottom: 0 }}
					>
						<CartesianGrid stroke={COLORS.grid} vertical={false} />
						<XAxis dataKey="week" tick={AXIS_TICK} tickLine={false} />
						<YAxis
							tick={AXIS_TICK}
							tickLine={false}
							axisLine={false}
							unit="d"
						/>
						<Tooltip
							contentStyle={TOOLTIP_STYLE}
							formatter={(v) => [`${v} days`, "Avg lead time"]}
						/>
						<Line
							type="monotone"
							dataKey="leadDays"
							stroke={COLORS.leadTime}
							strokeWidth={2}
							dot={{ r: 3 }}
							connectNulls
						/>
					</LineChart>
				</ResponsiveContainer>
			</ChartCard>

			<ChartCard
				title="Cycle time trend"
				emptyMessage={
					points.every((point) => point.cycleDays === null)
						? "No cycle times were recorded in this period."
						: undefined
				}
			>
				<ResponsiveContainer width="100%" height="100%" minWidth={0}>
					<LineChart
						data={points}
						margin={{ top: 5, right: 5, left: -20, bottom: 0 }}
					>
						<CartesianGrid stroke={COLORS.grid} vertical={false} />
						<XAxis dataKey="week" tick={AXIS_TICK} tickLine={false} />
						<YAxis
							tick={AXIS_TICK}
							tickLine={false}
							axisLine={false}
							unit="d"
						/>
						<Tooltip
							contentStyle={TOOLTIP_STYLE}
							formatter={(v) => [`${v} days`, "Avg cycle time"]}
						/>
						<Line
							type="monotone"
							dataKey="cycleDays"
							stroke={COLORS.cycleTime}
							strokeWidth={2}
							dot={{ r: 3 }}
							connectNulls
						/>
					</LineChart>
				</ResponsiveContainer>
			</ChartCard>

			<ChartCard title="Work in progress">
				<ResponsiveContainer width="100%" height="100%" minWidth={0}>
					<AreaChart
						data={points}
						margin={{ top: 5, right: 5, left: -20, bottom: 0 }}
					>
						<CartesianGrid stroke={COLORS.grid} vertical={false} />
						<XAxis dataKey="week" tick={AXIS_TICK} tickLine={false} />
						<YAxis
							tick={AXIS_TICK}
							tickLine={false}
							axisLine={false}
							allowDecimals={false}
						/>
						<Tooltip
							contentStyle={TOOLTIP_STYLE}
							formatter={(v) => [`${v} cards`, "WIP"]}
						/>
						<Area
							type="monotone"
							dataKey="wip"
							stroke={COLORS.wip}
							strokeWidth={2}
							fill={COLORS.wip}
							fillOpacity={0.15}
						/>
					</AreaChart>
				</ResponsiveContainer>
			</ChartCard>
		</div>
	);
}
