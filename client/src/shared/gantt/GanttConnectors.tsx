import {
	type ConnectorEnd,
	connectorColumns,
	connectorShape,
	type GanttConnector,
} from "./connectorGeometry";
import { PHASE_HEIGHT, useActiveRow, useGantt } from "./GanttContext";
import { useDragPreview } from "./GanttFeatureDrag";
import { shiftSpan } from "./ganttDates";

/** `rows` and `groups` as a length; the row height differs on touch screens. */
const down = (rows: number, groups: number) =>
	`calc(var(--gantt-row-height) * ${rows} + var(--gantt-phase-height) * ${groups})`;

/**
 * Connectors from the end of one bar to the start of another. Put it first in a
 * GanttFeatureList: it paints over the phase bands and under the bars, and
 * never takes the pointer. While a bar is dragged its connectors follow.
 */
export function GanttConnectors({
	connectors,
}: {
	connectors: GanttConnector[];
}) {
	const { windowStart, days, columnWidth, rowHeight, flatGroups } = useGantt();
	const active = useActiveRow();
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
				const highlighted = active === from.id || active === to.id;
				const height =
					(bottom.row - top.row) * rowHeight +
					(flatGroups ? 0 : (bottom.group - top.group) * PHASE_HEIGHT);
				const { left, width, path, verticalTip } = connectorShape(
					columns.from * columnWidth,
					columns.to * columnWidth,
					upwards,
					height,
					rowHeight,
					days * columnWidth,
				);
				return (
					<div
						key={id}
						data-testid="gantt-connector"
						data-highlight={highlighted || undefined}
						className={`absolute ${conflict ? "text-error-500" : highlighted ? "text-primary-600" : "text-neutral-400"}`}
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
							viewBox={`0 0 ${width} ${height}`}
							preserveAspectRatio="none"
						>
							<path
								d={path}
								fill="none"
								stroke="currentColor"
								strokeWidth={highlighted ? 1.75 : 1}
								strokeDasharray={conflict ? "5 3" : undefined}
								vectorEffect="non-scaling-stroke"
							/>
						</svg>
						{/* Outside the svg, whose y axis is stretched. */}
						<span
							className={`absolute -translate-x-full -translate-y-1/2 border-y-[3px] border-y-transparent border-l-[5px] border-l-current ${
								upwards ? "top-0" : "top-full"
							}`}
							style={
								verticalTip === undefined
									? { left: columns.to * columnWidth - left }
									: {
											left: verticalTip,
											transformOrigin: "right center",
											transform: upwards ? "rotate(-90deg)" : "rotate(90deg)",
											top: upwards
												? "calc(var(--gantt-row-height) / 2 - var(--gantt-bar-inset, 8px))"
												: "calc(100% - var(--gantt-row-height) / 2 + var(--gantt-bar-inset, 8px))",
										}
							}
						/>
					</div>
				);
			})}
		</div>
	);
}
