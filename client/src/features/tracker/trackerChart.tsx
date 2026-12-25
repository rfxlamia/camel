// The chart pieces the sprint reports share (#413).
export const CHART_COLORS = {
	remaining: "var(--chart-throughput)",
	completed: "var(--chart-wip)",
	added: "var(--chart-cycle-time)",
	takenOut: "var(--chart-lead-time)",
	grid: "var(--chart-grid)",
};
export const CHART_TICK = { fill: "var(--chart-tick)", fontSize: "0.75rem" };

/** Stripes of one colour, for a series told apart without it. */
export const stripes = (id: string, color: string) => (
	<defs>
		<pattern
			id={id}
			width={4}
			height={4}
			patternUnits="userSpaceOnUse"
			patternTransform="rotate(45)"
		>
			<rect width={2} height={4} fill={color} />
		</pattern>
	</defs>
);

export const stripedSwatch = (color: string) => ({
	background: `repeating-linear-gradient(45deg, ${color} 0 2px, transparent 2px 4px)`,
	border: `1px solid ${color}`,
});
