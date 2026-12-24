import { formatEstimate, itemEstimate } from "./estimateTime";
import type { WorkItem } from "./trackerTypes";

/** How long a Task or Subtask takes, on its row (#410). */
export function EstimateNote({ item }: { item: WorkItem }) {
	return (
		<span className="shrink-0 text-muted text-xs tabular-nums">
			{formatEstimate(itemEstimate(item))}
		</span>
	);
}
