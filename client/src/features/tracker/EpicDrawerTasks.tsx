import { Plus } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { buttonGhostClass } from "../../shared/atomClasses";
import { StatusGlyph, statusGlyphSpec } from "../../shared/TrackerGlyphs";
import { taskPath, useTaskLink } from "../../shared/taskLink";
import type { RollupResult } from "../../shared/trackerRollup";
import { EstimateNote } from "./EstimateNote";
import TrackerProgressBar from "./TrackerProgressBar";
import type { TrackerVocabulary, WorkItem } from "./trackerTypes";

const SHOWN = 6;

export function progressText(progress: RollupResult) {
	if (progress.kind === "no-tasks") return "No tasks yet";
	if (progress.kind === "no-active-work") return "No active work";
	const { completed, total } = progress;
	return `${completed} of ${total} ${total === 1 ? "task" : "tasks"}`;
}

/** Progress and Tasks of the Epic in the drawer. */
export function EpicDrawerTasks({
	progress,
	items,
	statuses,
	showEstimates,
	onAddTask,
	onShowInPlanning,
}: {
	progress: RollupResult;
	items: WorkItem[];
	statuses: TrackerVocabulary[];
	showEstimates: boolean;
	/** Left out for an Epic that takes no more Tasks. */
	onAddTask?: () => void;
	onShowInPlanning: () => void;
}) {
	const taskLink = useTaskLink();
	const [all, setAll] = useState(false);
	const shown = all ? items : items.slice(0, SHOWN);
	const hidden = items.length - shown.length;
	return (
		<section aria-label="Tasks" className="flex flex-col gap-2">
			<div className="flex items-baseline justify-between gap-3">
				<h3 className="font-semibold text-label text-sm">Tasks</h3>
				<span className="text-muted text-xs tabular-nums">
					{progressText(progress)}
				</span>
			</div>
			{progress.kind === "percent" && <TrackerProgressBar rollup={progress} />}
			{shown.length > 0 && (
				<ul className="-mx-2 flex flex-col">
					{shown.map((item) => (
						<li key={item.key}>
							<Link
								{...taskLink(taskPath(item.key))}
								className="flex items-center gap-x-3 rounded-md px-2 py-2 text-sm hover:bg-subtle focus-visible:outline-2 focus-visible:outline-focus any-pointer-coarse:min-h-11"
							>
								<StatusGlyph spec={statusGlyphSpec(statuses, item.status.id)} />
								<span className="sr-only">{item.status.name}</span>
								<span className="shrink-0 text-muted text-xs tabular-nums">
									{item.key}
								</span>
								<span className="min-w-0 flex-1 text-content wrap-anywhere">
									{item.title}
								</span>
								{showEstimates && <EstimateNote item={item} />}
							</Link>
						</li>
					))}
				</ul>
			)}
			<div className="-mx-2 flex flex-wrap gap-2">
				{hidden > 0 && (
					<button
						type="button"
						onClick={() => setAll(true)}
						className={`${buttonGhostClass} any-pointer-coarse:min-h-11`}
					>
						Show {hidden} more
					</button>
				)}
				{onAddTask && (
					<button
						type="button"
						onClick={onAddTask}
						className={`${buttonGhostClass} any-pointer-coarse:min-h-11`}
					>
						<Plus size={14} aria-hidden />
						Add task
					</button>
				)}
				<button
					type="button"
					onClick={onShowInPlanning}
					className={`${buttonGhostClass} any-pointer-coarse:min-h-11`}
				>
					Show in Planning
				</button>
			</div>
		</section>
	);
}
