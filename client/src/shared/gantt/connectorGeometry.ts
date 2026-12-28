import { type DateSpan, placeBar } from "./ganttDates";

/** One end of a connector: a feature's real dates and where its row is. */
export interface ConnectorEnd extends DateSpan {
	/** The feature's id, as given to its GanttFeatureItem. */
	id: string;
	/** 0-based row over all groups, counting rows without a bar. */
	row: number;
	/** 0-based group; every group has one band above its rows. */
	group: number;
}

export interface GanttConnector {
	id: string;
	from: ConnectorEnd;
	to: ConnectorEnd;
	/** Drawn dashed and red instead of plain. */
	conflict?: boolean;
}

/** The bars' visible facing edges in day columns; null when either is out of view. */
export function connectorColumns(
	from: DateSpan,
	to: DateSpan,
	windowStart: string,
	days: number,
): { from: number; to: number } | null {
	const first = placeBar(from, windowStart, days);
	const second = placeBar(to, windowStart, days);
	if (!first || !second) return null;
	return { from: first.startCol + first.span, to: second.startCol };
}

/** Round the elbows in pixel coordinates so distant rows keep small corners. */
export function connectorShape(
	fromX: number,
	toX: number,
	upwards: boolean,
	height = 100,
	rowHeight = height,
	gridWidth = Infinity,
) {
	const left = Math.min(fromX, toX);
	const width = Math.max(1, Math.abs(toX - fromX));
	const start = fromX - left,
		end = toX - left;
	const [a, b] = upwards ? [height, 0] : [0, height];
	const r = upwards ? -5 : 5;
	const mid = width / 2;
	if (toX - fromX >= 20) {
		return {
			left,
			width,
			verticalTip: undefined,
			path: `M${start},${a} H${mid - 5} Q${mid},${a} ${mid},${a + r} V${b - r} Q${mid},${b} ${mid + 5},${b} H${end}`,
		};
	}
	// Cross back between rows for overlapping or adjacent bars.
	const y = upwards ? height - rowHeight / 2 : rowHeight / 2;
	// At the grid boundaries leave or enter vertically, inside the visible bar.
	const exitVertical = fromX + 15 >= gridWidth;
	const enterVertical = toX <= 15;
	const right = exitVertical ? start - 6 : start + 15;
	const back = enterVertical ? end + 6 : end - 15;
	return {
		left,
		width,
		verticalTip: enterVertical ? back : undefined,
		path: [
			exitVertical
				? `M${right},${a}`
				: `M${start},${a} H${right - 5} Q${right},${a} ${right},${a + r}`,
			`V${y - r} Q${right},${y} ${right - 5},${y}`,
			`H${back + 5} Q${back},${y} ${back},${y + r}`,
			enterVertical
				? `V${b}`
				: `V${b - r} Q${back},${b} ${back + 5},${b} H${end}`,
		].join(" "),
	};
}
