import {
	type ConnectorEnd,
	connectorColumns,
	connectorShape,
	type GanttConnector,
} from "./connectorGeometry";
import { useGantt } from "./GanttContext";
import { useDragPreview } from "./GanttFeatureDrag";
import { shiftSpan } from "./ganttDates";

/** `rows` and `groups` as a length; the row height differs on touch screens. */
const down = (rows: number, groups: number) =>
	`calc(var(--gantt-row-height) * ${rows} + var(--gantt-phase-height) * ${groups})`;

/**
 * Curves from the end of one bar to the start of another. Put it first in a
 * GanttFeatureList: it paints over the phase bands and under the bars, and
 * never takes the pointer. While a bar is dragged its curves follow.
 */
export function GanttConnectors({
	connectors,
}: {
	connectors: GanttConnector[];
}) {
	const { windowStart, days, columnWidth } = useGantt();
	const preview = useDragPreview();
	const shown = (end: ConnectorEnd) =>
		preview?.featureId === end.id
			? shiftSpan(end, preview.mode, preview.days)
			: end;

	return (
		<div
			aria-hidden
			className="pointer-events-none absolute inset-0 overflow-hidden"
		>
			{connectors.map(({ id, from, to, conflict }) => {
				const columns = connectorColumns(
					shown(from),
					shown(to),
					windowStart,
					days,
				);
				if (!columns) return null;
				const upwards = to.row < from.row;
				const [top, bottom] = upwards ? [to, from] : [from, to];
				const { left, width, path } = connectorShape(
					columns.from * columnWidth,
					columns.to * columnWidth,
					upwards,
				);
				return (
					<div
						key={id}
						data-testid="gantt-connector"
						className={`absolute ${conflict ? "text-error-500" : "text-neutral-600"}`}
						style={{
							left,
							width,
							top: down(top.row + 0.5, top.group + 1),
							height: down(bottom.row - top.row, bottom.group - top.group),
						}}
					>
						<svg
							aria-hidden
							className="block h-full w-full overflow-visible"
							viewBox={`0 0 ${width} 100`}
							preserveAspectRatio="none"
						>
							<path
								d={path}
								fill="none"
								stroke="currentColor"
								strokeWidth={1.5}
								strokeDasharray={conflict ? "5 3" : undefined}
								vectorEffect="non-scaling-stroke"
							/>
						</svg>
						{/* Outside the svg, whose y axis is stretched. */}
						<span
							className={`absolute -translate-x-full -translate-y-1/2 border-y-4 border-y-transparent border-l-6 border-l-current ${
								upwards ? "top-0" : "top-full"
							}`}
							style={{ left: columns.to * columnWidth - left }}
						/>
					</div>
				);
			})}
		</div>
	);
}
