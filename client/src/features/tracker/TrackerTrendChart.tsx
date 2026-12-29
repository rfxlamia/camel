// #413: what each ended sprint finished. A sprint ended early is striped and
// labelled, not only coloured otherwise.
import { useId } from "react";
import {
	Bar,
	BarChart,
	CartesianGrid,
	ResponsiveContainer,
	Tooltip,
	XAxis,
	YAxis,
} from "recharts";
import { TrendLegend } from "./TrendLegend";
import { CHART_COLORS, CHART_TICK, stripes } from "./trackerChart";
import type { SprintTrends } from "./trackerSprintApi";
import { trendPoints } from "./trendModel";

const color = CHART_COLORS.completed;
const tooltip = {
	backgroundColor: "var(--ui-elevated)",
	borderRadius: "var(--radius-md)",
	border: `1px solid ${CHART_COLORS.grid}`,
	boxShadow: "var(--shadow-md)",
	fontSize: "var(--text-sm)",
};

export default function TrackerTrendChart({
	data,
	unit,
	compact,
}: {
	data: SprintTrends;
	unit: "tasks" | "time";
	/** Report view: the legend and the title live beside the chart. */
	compact?: boolean;
}) {
	const pattern = useId();
	const title = unit === "tasks" ? "Tasks done" : "Estimated hours done";
	return (
		<figure className="min-w-0">
			<figcaption
				className={compact ? "sr-only" : "font-semibold text-label text-xs"}
			>
				{title} per sprint
			</figcaption>
			<div
				className={`w-full ${compact ? "h-40 min-h-[160px]" : "mt-2 h-48 min-h-[192px]"}`}
			>
				<ResponsiveContainer width="100%" height="100%" minWidth={0}>
					<BarChart
						aria-label={`${title} per sprint`}
						data={trendPoints(data, unit)}
						margin={{ top: 5, right: 5, left: -20, bottom: 0 }}
					>
						{stripes(pattern, color)}
						<CartesianGrid stroke={CHART_COLORS.grid} vertical={false} />
						<XAxis dataKey="label" tick={CHART_TICK} tickLine={false} />
						<YAxis
							tick={CHART_TICK}
							tickLine={false}
							axisLine={false}
							allowDecimals={unit === "time"}
						/>
						<Tooltip contentStyle={tooltip} />
						<Bar
							dataKey="full"
							name={title}
							stackId="sprint"
							fill={color}
							radius={compact ? [8, 8, 0, 0] : undefined}
							maxBarSize={compact ? 64 : undefined}
							isAnimationActive={false}
						/>
						<Bar
							dataKey="early"
							name={`${title}, ended early`}
							stackId="sprint"
							fill={`url(#${pattern})`}
							stroke={color}
							radius={compact ? [8, 8, 0, 0] : undefined}
							maxBarSize={compact ? 64 : undefined}
							isAnimationActive={false}
						/>
					</BarChart>
				</ResponsiveContainer>
			</div>
			{!compact && (
				<div className="mt-1 text-muted">
					<TrendLegend />
				</div>
			)}
		</figure>
	);
}
