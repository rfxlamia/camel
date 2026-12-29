export type Arc = { key: string; value: number; color: string };

const R = 80;
const C = 2 * Math.PI * R;
/** Three quarters of the circle, open at the bottom. */
const SPAN = 0.75 * C;

/**
 * An open ring cut into arcs, one per value, in the order given. Round ends
 * stand outside their dash, so each dash is shortened by one stroke width.
 */
export function ArcGauge({
	arcs,
	width,
}: {
	arcs: Arc[];
	/** Stroke width in the 200 x 200 drawing. */
	width: number;
}) {
	const shown = arcs.filter((arc) => arc.value > 0);
	const total = shown.reduce((sum, arc) => sum + arc.value, 0);
	const gap = shown.length > 1 ? width * 0.5 : 0;
	const room = SPAN - gap * (shown.length - 1);
	let start = 0;
	return (
		<svg viewBox="0 0 200 200" className="size-full" aria-hidden>
			<g
				transform="rotate(135 100 100)"
				fill="none"
				strokeLinecap="round"
				strokeWidth={width}
			>
				<circle
					cx="100"
					cy="100"
					r={R}
					stroke="var(--chart-grid)"
					strokeDasharray={`${SPAN - width} ${C}`}
					strokeDashoffset={-width / 2}
				/>
				{shown.map((arc) => {
					const length = (arc.value / total) * room;
					const at = start;
					start += length + gap;
					return (
						<circle
							key={arc.key}
							cx="100"
							cy="100"
							r={R}
							stroke={arc.color}
							strokeDasharray={`${Math.max(0.01, length - width)} ${C}`}
							strokeDashoffset={-(at + width / 2)}
						/>
					);
				})}
			</g>
		</svg>
	);
}
