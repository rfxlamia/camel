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

/** Keeps a visible bend when the edges are close or on one line. */
const MIN_BEND = 24;

/**
 * An S-curve between two edges (in pixels) that leaves to the right and
 * arrives from the left. Its height is 100 units, stretched to the rows by
 * the svg, so x stays in pixels while y follows the CSS row height.
 */
export function connectorShape(fromX: number, toX: number, upwards: boolean) {
	const left = Math.min(fromX, toX);
	const x1 = fromX - left;
	const x2 = toX - left;
	const bend = Math.max(MIN_BEND, Math.abs(toX - fromX) / 2);
	const [y1, y2] = upwards ? [100, 0] : [0, 100];
	return {
		left,
		width: Math.max(1, Math.abs(toX - fromX)),
		path: `M${x1},${y1} C${x1 + bend},${y1} ${x2 - bend},${y2} ${x2},${y2}`,
	};
}
