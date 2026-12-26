import { ChevronRight, Flag, Play } from "lucide-react";
import { type ReactNode, useState } from "react";
import {
	buttonGhostClass,
	buttonPrimaryClass,
	buttonSecondaryClass,
} from "../../shared/atomClasses";
import { formatDateRange } from "../../shared/trackerUtils";
import { itemEstimate } from "./estimateTime";
import { focusPage } from "./focusPage";
import { PlanningMenuButton } from "./PlanningMenuButton";
import { isClosedTask } from "./sprintPlanning";
import type { TrackerSprint, WorkItem } from "./trackerTypes";

/** One group on Planning, and its header: the only tinted area. */
export const planningGroupClass =
	"rounded-lg border border-line bg-surface shadow-sm";
export const planningHeaderClass =
	"rounded-t-[calc(var(--radius-lg)-1px)] bg-primary-100 px-3 py-2.5 last:rounded-b-[calc(var(--radius-lg)-1px)] md:px-4";

interface Props {
	sprint: TrackerSprint;
	canManage: boolean;
	/** Its Tasks, and whether to show the time they take. */
	items: readonly WorkItem[];
	showEstimates: boolean;
	/** Its name, state and figures. */
	heading: ReactNode;
	/** Not given while it cannot start. */
	onStart?: (button: HTMLButtonElement) => void;
	/** A start is being saved. */
	starting: boolean;
	/** The next one to start, so starting it is the main action. */
	first: boolean;
	onAsk: () => void;
	onEnd: () => void;
	onEdit: () => void;
	onDelete: () => void;
	/** How far it is, while it runs. */
	report?: ReactNode;
	/** Its Tasks; nothing while the group is closed. */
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
	heading,
	onStart,
	starting,
	first,
	onAsk,
	onEnd,
	onEdit,
	onDelete,
	report,
	children,
}: Props) {
	const [reporting, setReporting] = useState(false);
	const canAsk =
		showEstimates &&
		items.some((item) => !isClosedTask(item) && itemEstimate(item).missing > 0);
	return (
		<section aria-label={sprint.name} className={planningGroupClass}>
			<div
				className={`flex flex-wrap items-start justify-between gap-x-4 gap-y-2 ${planningHeaderClass}`}
			>
				<div className="min-w-48 flex-1">
					{heading}
					{/* In line with the name, past the button before it. */}
					<div className="pl-8.5 any-pointer-coarse:pl-11.5">
						<p className="text-muted text-xs tabular-nums">
							{plannedDates(sprint)}
						</p>
						{sprint.goal && (
							<p className="mt-1 max-w-prose whitespace-pre-wrap text-content text-sm wrap-anywhere">
								{sprint.goal}
							</p>
						)}
					</div>
				</div>
				{canManage && (
					<div className="flex flex-wrap items-center gap-2">
						{onStart && (
							<button
								type="button"
								aria-label={`Start ${sprint.name}`}
								// Not `disabled`, which would drop the focus.
								aria-disabled={starting}
								onClick={(event) => onStart(event.currentTarget)}
								className={`${first ? buttonPrimaryClass : buttonSecondaryClass} aria-disabled:cursor-wait any-pointer-coarse:min-h-11`}
							>
								<Play size={13} aria-hidden />
								Start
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
						<PlanningMenuButton
							label={`More actions for ${sprint.name}`}
							onLost={() =>
								// After React has taken the sprint and its menu out.
								queueMicrotask(() => {
									if (document.activeElement === document.body) focusPage();
								})
							}
							choices={[
								{ id: "edit", label: "Edit", onChoose: onEdit },
								...(canAsk
									? [{ id: "ask", label: "Ask for estimates", onChoose: onAsk }]
									: []),
								...(sprint.state === "planned"
									? [{ id: "delete", label: "Delete", onChoose: onDelete }]
									: []),
							]}
						/>
					</div>
				)}
			</div>
			{report && (
				<div className="px-3 pt-2 md:px-4">
					<button
						type="button"
						aria-expanded={reporting}
						onClick={() => setReporting(!reporting)}
						className={`${buttonGhostClass} -ml-3 any-pointer-coarse:min-h-11`}
					>
						<ChevronRight
							size={14}
							aria-hidden
							className={reporting ? "rotate-90" : ""}
						/>
						Sprint progress
					</button>
					{reporting && report}
				</div>
			)}
			{children}
		</section>
	);
}
