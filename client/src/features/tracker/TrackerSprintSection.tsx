import { Clock, Flag, Pencil, Play, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { buttonSecondaryClass } from "../../shared/atomClasses";
import { formatDateRange } from "../../shared/trackerUtils";
import { itemEstimate } from "./estimateTime";
import { isClosedTask } from "./sprintPlanning";
import { TrackerPlanningGroupHeading } from "./TrackerPlanningGroupHeading";
import type { TrackerSprint, WorkItem } from "./trackerTypes";

interface Props {
	sprint: TrackerSprint;
	canManage: boolean;
	/** Its Tasks, and whether to show the time they take. */
	items: readonly WorkItem[];
	showEstimates: boolean;
	/** Not given while it cannot start. */
	onStart?: (button: HTMLButtonElement) => void;
	/** A start is being saved. */
	starting: boolean;
	onAsk: () => void;
	onEnd: () => void;
	onEdit: () => void;
	onDelete: () => void;
	/** How far it is, while it runs. */
	report?: ReactNode;
	/** The rows of its Tasks. */
	children: ReactNode;
}

/** The planned dates in words; a single date says which one it is. */
export function plannedDates({ startDate, endDate }: TrackerSprint): string {
	const range = formatDateRange(startDate, endDate);
	if (!range) return "No dates yet";
	if (!endDate) return `Starts ${range}`;
	return startDate ? range : `Ends ${range}`;
}

/** One sprint in the Planning view. */
export function TrackerSprintSection({
	sprint,
	canManage,
	items,
	showEstimates,
	onStart,
	starting,
	onAsk,
	onEnd,
	onEdit,
	onDelete,
	report,
	children,
}: Props) {
	const canAsk =
		showEstimates &&
		items.some((item) => !isClosedTask(item) && itemEstimate(item).missing > 0);
	return (
		<section
			aria-label={sprint.name}
			className="rounded-lg border border-line bg-surface px-3 py-2.5 shadow-sm md:px-4"
		>
			<div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
				<div className="min-w-48 flex-1">
					<TrackerPlanningGroupHeading
						sprint={sprint}
						items={items}
						showEstimates={showEstimates}
					/>
					<p className="text-muted text-xs tabular-nums">
						{plannedDates(sprint)}
					</p>
					{sprint.goal && (
						<p className="mt-1 max-w-prose whitespace-pre-wrap text-content text-sm wrap-anywhere">
							{sprint.goal}
						</p>
					)}
				</div>
				{canManage && (
					<div className="flex flex-wrap gap-2">
						{onStart && (
							<button
								type="button"
								aria-label={`Start ${sprint.name}`}
								// Not `disabled`, which would drop the focus.
								aria-disabled={starting}
								onClick={(event) => onStart(event.currentTarget)}
								className={`${buttonSecondaryClass} aria-disabled:cursor-wait any-pointer-coarse:min-h-11`}
							>
								<Play size={13} aria-hidden />
								Start
							</button>
						)}
						{canAsk && (
							<button
								type="button"
								aria-label={`Ask for estimates in ${sprint.name}`}
								onClick={onAsk}
								className={`${buttonSecondaryClass} any-pointer-coarse:min-h-11`}
							>
								<Clock size={13} aria-hidden />
								Ask for estimates
							</button>
						)}
						{sprint.state === "running" && (
							<button
								type="button"
								aria-label={`End sprint: ${sprint.name}`}
								onClick={onEnd}
								className={`${buttonSecondaryClass} any-pointer-coarse:min-h-11`}
							>
								<Flag size={13} aria-hidden />
								End sprint
							</button>
						)}
						<button
							type="button"
							aria-label={`Edit ${sprint.name}`}
							onClick={onEdit}
							className={`${buttonSecondaryClass} any-pointer-coarse:min-h-11`}
						>
							<Pencil size={13} aria-hidden />
							Edit
						</button>
						{sprint.state === "planned" && (
							<button
								type="button"
								aria-label={`Delete ${sprint.name}`}
								onClick={onDelete}
								className={`${buttonSecondaryClass} any-pointer-coarse:min-h-11`}
							>
								<Trash2 size={13} aria-hidden />
								Delete
							</button>
						)}
					</div>
				)}
			</div>
			{report}
			{children}
		</section>
	);
}
