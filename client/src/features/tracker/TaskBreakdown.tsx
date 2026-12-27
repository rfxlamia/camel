import { type ComponentProps, useState } from "react";
import { createPortal } from "react-dom";
import { TaskEstimate } from "./TaskEstimate";
import { TaskSubtasks } from "./TaskSubtasks";
import type { WorkItem } from "./trackerTypes";
import type { SubtaskSource } from "./useSubtasks";

type EstimateProps = ComponentProps<typeof TaskEstimate>;

/** What a Task consists of: its Subtasks, and the time all of it takes. */
export function TaskBreakdown({
	source,
	estimateTarget,
	item,
	statuses,
	...estimate
}: {
	source: SubtaskSource;
	estimateTarget?: HTMLElement | null;
	item: WorkItem;
	statuses: ComponentProps<typeof TaskSubtasks>["statuses"];
} & Pick<EstimateProps, "workspaceId" | "projects" | "userId" | "onChanged">) {
	const [loads, setLoads] = useState(0);
	const project = estimate.projects.find(({ id }) => id === item.projectId);
	const showEstimates = project?.timeEstimatesEnabled ?? false;
	const editor = (
		<TaskEstimate {...estimate} item={item} revision={Math.max(loads, 1)} />
	);
	return (
		<div data-no-card-lease>
			{!item.parent && (
				<TaskSubtasks
					source={source}
					task={item}
					statuses={statuses}
					onLoads={setLoads}
					// Estimates come and go with the project and its setting.
					reloadKey={`${item.projectId}:${showEstimates}`}
					showEstimates={showEstimates}
					className="mt-10 border-neutral-200 border-t pt-6"
				/>
			)}
			{/* The first load tells of no change. */}
			{estimateTarget === undefined
				? editor
				: estimateTarget && createPortal(editor, estimateTarget)}
		</div>
	);
}
