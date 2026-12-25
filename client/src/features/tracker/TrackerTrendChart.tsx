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
import {
	CHART_COLORS,
	CHART_TICK,
	stripedSwatch,
	stripes,
} from "./trackerChart";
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
}: {
	data: SprintTrends;
	unit: "tasks" | "time";
}) {
	const pattern = useId();
	const title = unit === "tasks" ? "Tasks done" : "Estimated hours done";
	const swatch = "inline-block h-3 w-3 shrink-0";
	return (
		<figure className="min-w-0">
			<figcaption className="font-semibold text-label text-xs">
				{title} per sprint
			</figcaption>
			<div className="mt-2 h-48 min-h-[192px] w-full">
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
							isAnimationActive={false}
						/>
						<Bar
							dataKey="early"
							name={`${title}, ended early`}
							stackId="sprint"
							fill={`url(#${pattern})`}
							stroke={color}
							isAnimationActive={false}
						/>
					</BarChart>
				</ResponsiveContainer>
			</div>
			<ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-muted text-xs">
				<li className="flex items-center gap-1.5">
					<span
						aria-hidden="true"
						className={swatch}
						style={{ background: color }}
					/>
					Ran to the end, solid
				</li>
				<li className="flex items-center gap-1.5">
					<span
						aria-hidden="true"
						className={swatch}
						style={stripedSwatch(color)}
					/>
					Ended early, striped
				</li>
			</ul>
		</figure>
	);
}
