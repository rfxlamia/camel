import { Minus, TrendingDown, TrendingUp } from "lucide-react";
import { Area, AreaChart, ResponsiveContainer } from "recharts";
import { tagClass } from "../../shared/atomClasses";
import type { ChartPoint, Delta, Tone } from "./dashboardMetrics";

const TONE_CLASS: Record<Tone, string> = {
	good: "bg-success-100 text-success-900",
	bad: "bg-error-100 text-error-900",
	flat: "bg-neutral-100 text-neutral-500",
};

function DeltaPill({ delta }: { delta: Delta }) {
	const Icon =
		delta.direction === "up"
			? TrendingUp
			: delta.direction === "down"
				? TrendingDown
				: Minus;
	return (
		<span className={`gap-1 ${tagClass} ${TONE_CLASS[delta.tone]}`}>
			<Icon size={12} aria-hidden />
			{delta.text}
		</span>
	);
}

/** Axis-less mini trend behind a KPI value. */
function Sparkline({
	points,
	dataKey,
	color,
}: {
	points: ChartPoint[];
	dataKey: keyof ChartPoint;
	color: string;
}) {
	if (points.length < 2) return null;
	const id = `spark-${String(dataKey)}`;
	return (
		<div className="h-9">
			<ResponsiveContainer width="100%" height="100%" minWidth={0}>
				<AreaChart
					data={points}
					margin={{ top: 4, right: 0, left: 0, bottom: 0 }}
				>
					<defs>
						<linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
							<stop offset="0%" stopColor={color} stopOpacity={0.22} />
							<stop offset="100%" stopColor={color} stopOpacity={0} />
						</linearGradient>
					</defs>
					<Area
						type="monotone"
						dataKey={dataKey}
						stroke={color}
						strokeWidth={1.5}
						fill={`url(#${id})`}
						connectNulls
						dot={false}
						isAnimationActive={false}
					/>
				</AreaChart>
			</ResponsiveContainer>
		</div>
	);
}

/** One flow-metric tile: value, week-over-week delta, and a sparkline. */
export default function KpiCard({
	label,
	value,
	delta,
	points,
	dataKey,
	color,
	featured = false,
}: {
	label: string;
	value: string;
	delta: Delta | null;
	points: ChartPoint[];
	dataKey: keyof ChartPoint;
	color: string;
	featured?: boolean;
}) {
	return (
		<section
			className={`relative flex flex-col overflow-hidden rounded-xl border p-4 ${
				featured
					? "border-primary-200 bg-gradient-to-br from-primary-100/70 via-white to-white shadow-sm"
					: "border-neutral-200 bg-white"
			}`}
		>
			{featured && (
				<span
					className="absolute inset-y-0 left-0 w-1 bg-primary-500"
					aria-hidden
				/>
			)}
			<h3 className="text-sm font-medium text-neutral-600">{label}</h3>
			<p className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums text-neutral-900">
				{value}
			</p>
			<div className="mt-1 min-h-5">{delta && <DeltaPill delta={delta} />}</div>
			<div className="mt-2 -mb-1">
				<Sparkline points={points} dataKey={dataKey} color={color} />
			</div>
		</section>
	);
}
