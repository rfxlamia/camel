import { Pencil, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { buttonSecondaryClass } from "../../shared/atomClasses";
import { formatDateRange } from "../../shared/trackerUtils";
import { TrackerPlanningGroupHeading } from "./TrackerPlanningGroupHeading";
import type { TrackerSprint } from "./trackerTypes";

interface Props {
	sprint: TrackerSprint;
	canManage: boolean;
	taskCount: number;
	onEdit: () => void;
	onDelete: () => void;
	/** Its Tasks. */
	children: ReactNode;
}

/** The planned dates in words; a single date says which one it is. */
function plannedDates({ startDate, endDate }: TrackerSprint): string {
	const range = formatDateRange(startDate, endDate);
	if (!range) return "No dates yet";
	if (!endDate) return `Starts ${range}`;
	return startDate ? range : `Ends ${range}`;
}

/** One sprint in the Planning view. */
export function TrackerSprintSection({
	sprint,
	canManage,
	taskCount,
	onEdit,
	onDelete,
	children,
}: Props) {
	return (
		<section
			aria-label={sprint.name}
			className="rounded-lg border border-line bg-surface px-3 py-2.5 shadow-sm md:px-4"
		>
			<div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
				<div className="min-w-48 flex-1">
					<TrackerPlanningGroupHeading sprint={sprint} taskCount={taskCount} />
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
					<div className="flex shrink-0 gap-2">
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
			{children}
		</section>
	);
}
