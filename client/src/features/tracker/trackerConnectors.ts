import type {
	ConnectorEnd,
	GanttConnector,
} from "../../shared/gantt/connectorGeometry";
import type { TimelineRow } from "./trackerTimelineModel";
import type { TrackerDependency, WorkItem } from "./trackerTypes";

export interface TrackerConnector extends GanttConnector {
	predecessor: WorkItem;
	successor: WorkItem;
	/** Both bars are in the window. A drag can still bring one in or out. */
	visible: boolean;
}

/** Links between dated tasks, placed by their rows (every row of each group). */
export function placeConnectors(
	groups: TimelineRow[][],
	links: TrackerDependency[],
): TrackerConnector[] {
	const placed = new Map<number, { row: TimelineRow; end: ConnectorEnd }>();
	let index = 0;
	groups.forEach((rows, group) => {
		for (const row of rows) {
			if (row.dates) {
				placed.set(row.item.id, {
					row,
					end: { ...row.dates, id: row.item.key, row: index, group },
				});
			}
			index++;
		}
	});
	return links.flatMap(({ predecessorId, successorId }) => {
		const from = placed.get(predecessorId);
		const to = placed.get(successorId);
		if (!from || !to) return [];
		return [
			{
				id: `${predecessorId}-${successorId}`,
				from: from.end,
				to: to.end,
				predecessor: from.row.item,
				successor: to.row.item,
				visible: from.row.bar !== null && to.row.bar !== null,
			},
		];
	});
}
