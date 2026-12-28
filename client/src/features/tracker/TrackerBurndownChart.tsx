// #413: remaining work by day, with what was completed and how the scope
// changed. The series differ by shape and pattern, not only by colour.
import { useId } from "react";
import {
	Area,
	Bar,
	CartesianGrid,
	ComposedChart,
	Line,
	ResponsiveContainer,
	Tooltip,
	XAxis,
	YAxis,
} from "recharts";
import { type BurndownPoint, burndownPoints } from "./burndownModel";
import {
	CHART_COLORS as COLORS,
	stripedSwatch,
	stripes,
	CHART_TICK as TICK,
} from "./trackerChart";
import type { SprintBurndown } from "./trackerSprintApi";

function Legend({ unit }: { unit: string }) {
	const swatch = "inline-block h-3 w-3 shrink-0";
	return (
		<ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-muted text-xs">
			<li className="flex items-center gap-1.5">
				<svg aria-hidden="true" className="h-3 w-5" viewBox="0 0 20 12">
					<path d="M0 6h20" stroke={COLORS.remaining} strokeWidth={2} />
					<circle cx={10} cy={6} r={3} fill={COLORS.remaining} />
				</svg>
				Remaining, line ({unit})
			</li>
			<li className="flex items-center gap-1.5">
				<span
					aria-hidden="true"
					className={swatch}
					style={{ background: COLORS.completed }}
				/>
				Completed, solid
			</li>
			<li className="flex items-center gap-1.5">
				<span
					aria-hidden="true"
					className={swatch}
					style={stripedSwatch(COLORS.added)}
				/>
				Work added, striped
			</li>
			<li className="flex items-center gap-1.5">
				<span
					aria-hidden="true"
					className={swatch}
					style={{ border: `2px solid ${COLORS.takenOut}` }}
				/>
				Work taken out, outlined and below zero
			</li>
		</ul>
	);
}

/** The day's bars and line in words, for the pointer and the keyboard. */
function Movements({ point, unit }: { point: BurndownPoint; unit: string }) {
	return (
		<div className="rounded-md border border-line bg-elevated px-3 py-2 text-content text-xs tabular-nums shadow-md">
			<p className="font-semibold">{point.label}</p>
			<p>
				Remaining: {point.remaining} {unit}
			</p>
			<p>
				Completed: {point.completed} {unit}
			</p>
			<p>
				Work added: {point.added} {unit}
			</p>
			<p>
				Work taken out: {Math.abs(point.takenOut)} {unit}
			</p>
		</div>
	);
}

export default function TrackerBurndownChart({
	data,
	sprintName,
	reportView,
}: {
	reportView?: boolean;
	data: SprintBurndown;
	sprintName: string;
}) {
	const pattern = useId();
	const fill = useId();
	const unit = data.unit === "time" ? "hours" : "tasks";
	return (
		<>
			<div
				role={reportView ? "img" : undefined}
				aria-label={
					reportView ? `Remaining ${unit} for ${sprintName}` : undefined
				}
				className={reportView ? "h-44 w-full" : "h-56 min-h-[224px] w-full"}
			>
				<ResponsiveContainer width="100%" height="100%" minWidth={0}>
					<ComposedChart
						aria-label={`Burndown of ${sprintName} in ${unit}`}
						data={burndownPoints(data)}
						margin={{ top: 5, right: 5, left: -20, bottom: 0 }}
					>
						{!reportView && stripes(pattern, COLORS.added)}
						<CartesianGrid stroke={COLORS.grid} vertical={false} />
						<XAxis dataKey="label" tick={TICK} tickLine={false} />
						<YAxis
							tick={TICK}
							tickLine={false}
							axisLine={false}
							allowDecimals={data.unit === "time"}
						/>
						{reportView ? (
							<Tooltip formatter={(value) => [value, `Remaining ${unit}`]} />
						) : (
							<Tooltip
								content={({ active, payload }) =>
									active && payload?.[0] ? (
										<Movements point={payload[0].payload} unit={unit} />
									) : null
								}
							/>
						)}
						{!reportView && (
							<Bar
								dataKey="completed"
								fill={COLORS.completed}
								isAnimationActive={false}
							/>
						)}
						{!reportView && (
							<Bar
								dataKey="added"
								isAnimationActive={false}
								fill={`url(#${pattern})`}
								stroke={COLORS.added}
							/>
						)}
						{!reportView && (
							<Bar
								dataKey="takenOut"
								isAnimationActive={false}
								fill="transparent"
								stroke={COLORS.takenOut}
								strokeWidth={2}
							/>
						)}
						{reportView && (
							<>
								<defs>
									<linearGradient id={fill} x1="0" y1="0" x2="0" y2="1">
										<stop
											offset="0%"
											stopColor={COLORS.remaining}
											stopOpacity={0.25}
										/>
										<stop
											offset="100%"
											stopColor={COLORS.remaining}
											stopOpacity={0}
										/>
									</linearGradient>
								</defs>
								<Area
									dataKey="remaining"
									isAnimationActive={false}
									stroke="none"
									fill={`url(#${fill})`}
								/>
							</>
						)}
						<Line
							dataKey="remaining"
							isAnimationActive={false}
							stroke={COLORS.remaining}
							strokeWidth={2}
							dot={reportView && data.days.length > 10 ? false : { r: 3 }}
						/>
					</ComposedChart>
				</ResponsiveContainer>
			</div>
			{!reportView && <Legend unit={unit} />}
		</>
	);
}
