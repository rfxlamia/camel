import { Minus, TrendingDown, TrendingUp } from "lucide-react";
import { Area, AreaChart, ResponsiveContainer } from "recharts";
import { tagClass } from "../../shared/atomClasses";
import type { ChartPoint, Delta, Tone } from "./dashboardMetrics";

const TONE_CLASS: Record<Tone, string> = {
	good: "bg-success-100 text-success-900",
	bad: "bg-error-100 text-error-900",
	flat: "bg-neutral-100 text-neutral-600",
};

/** On the hero the pill must stay opaque and legible, so tone tint is dropped. */
const ON_HERO_CLASS = "bg-white text-primary-800";

function DeltaPill({ delta, onHero }: { delta: Delta; onHero: boolean }) {
	const Icon =
		delta.direction === "up"
			? TrendingUp
			: delta.direction === "down"
				? TrendingDown
				: Minus;
	return (
		<span
			className={`gap-1 ${tagClass} ${onHero ? ON_HERO_CLASS : TONE_CLASS[delta.tone]}`}
		>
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
	dataKey: Exclude<keyof ChartPoint, "week">;
	color: string;
}) {
	if (points.filter((point) => point[dataKey] !== null).length < 2) return null;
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
	dataKey: Exclude<keyof ChartPoint, "week">;
	color: string;
	featured?: boolean;
}) {
	const sparkColor = featured ? "#ffffff" : color;
	return (
		<section
			className={`relative flex flex-col overflow-hidden p-5 ${
				featured
					? "rounded-xl bg-hero text-white shadow-glow"
					: "rounded-lg border border-neutral-200 bg-white shadow-md"
			}`}
		>
			<h3
				className={`font-medium text-[13px] ${featured ? "text-white" : "text-neutral-600"}`}
			>
				{label}
			</h3>
			<p
				className={`mt-1.5 font-bold tabular-nums tracking-tight ${
					featured
						? "text-[31px] leading-[1.2]"
						: "text-[25px] text-ink leading-[1.3]"
				}`}
			>
				{value}
			</p>
			<div className="mt-1 min-h-5">
				{delta && <DeltaPill delta={delta} onHero={featured} />}
			</div>
			<div className="mt-2 -mb-1">
				<Sparkline points={points} dataKey={dataKey} color={sparkColor} />
			</div>
		</section>
	);
}
