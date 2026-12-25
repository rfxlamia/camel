import type { ComponentProps } from "react";
import { api } from "../../api";
import { ApiError } from "../../shared/apiRequest";
import { GanttWindowControls, useGanttWindow } from "../../shared/gantt";
import { dayDiff } from "../../shared/gantt/ganttDates";
import { refusalReason } from "./projectSaveError";
import { TrackerBaselines } from "./TrackerBaselines";
import { TrackerPhaseForm } from "./TrackerPhaseForm";
import { TrackerTimeline } from "./TrackerTimeline";
import { TrackerTimelineEmpty } from "./TrackerTimelineEmpty";
import type { TrackerProject, WorkItem } from "./trackerTypes";
import { useProjectDependencies } from "./useProjectDependencies";

/**
 * Timeline with its zoom and week navigation. The window starts on this
 * week's Monday; Previous / Next move by the window's length and Today (or a
 * zoom change) returns to the current week.
 */
export function TrackerTimelinePanel({
	workspaceId,
	project,
	itemsByPhase,
	allItemsByPhase,
	onOpenItem,
	onReschedule,
	onReload,
	onAddTask,
}: {
	workspaceId: number;
	project: TrackerProject;
	itemsByPhase: Map<number | null, WorkItem[]>;
	/** Reloads the project so the new phase shows. */
	onReload: () => Promise<unknown>;
	/** Starts the first Task from an empty project. */
	onAddTask: () => void;
} & Pick<
	ComponentProps<typeof TrackerTimeline>,
	"allItemsByPhase" | "onOpenItem" | "onReschedule"
>) {
	const controls = useGanttWindow();
	const { days, today, firstMonday, windowStart, windowEnd, setOffset } =
		controls;
	const dependencies = useProjectDependencies(workspaceId, project.id, project);
	const canManage = project.canManage ?? false;
	// Every Task counts, so a filter that hides them all keeps the timeline.
	const empty =
		project.phases.length === 0 && (allItemsByPhase ?? itemsByPhase).size === 0;
	const errors = [dependencies.error && "Couldn't load task links."].filter(
		(error) => typeof error === "string",
	);

	return (
		<>
			<div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 px-4 pb-3 @min-[48rem]/project:justify-end @min-[48rem]/project:py-3 @min-[48rem]/project:pl-0 md:px-6 any-pointer-coarse:[&_button]:min-h-11 any-pointer-coarse:[&_button]:min-w-11 any-pointer-coarse:[&_input]:min-h-11">
				<GanttWindowControls controls={controls} />
				<TrackerPhaseForm
					canAdd={canManage}
					defaultDate={
						today >= windowStart && today <= windowEnd ? today : windowStart
					}
					onAdd={async (name, startDate, endDate) => {
						try {
							await api.createTrackerPhase(workspaceId, project.id, {
								name,
								startDate,
								endDate,
							});
						} catch (err) {
							if (refusalReason(err) !== null) void onReload();
							throw new Error(
								err instanceof ApiError
									? err.message
									: "Couldn't add the phase.",
								{ cause: err },
							);
						}
						await onReload();
						setOffset(Math.floor(dayDiff(firstMonday, startDate) / days));
					}}
				/>
			</div>
			{errors.map((error) => (
				<p
					key={error}
					role="alert"
					className="col-span-full px-4 text-error-700 text-sm md:px-6"
				>
					{error}
				</p>
			))}
			<TrackerBaselines
				key={project.id}
				workspaceId={workspaceId}
				project={project}
				itemsByPhase={allItemsByPhase ?? itemsByPhase}
				onReload={onReload}
			/>
			<div className="col-span-full min-w-0">
				{empty ? (
					<TrackerTimelineEmpty canManage={canManage} onAddTask={onAddTask} />
				) : (
					<TrackerTimeline
						project={project}
						itemsByPhase={itemsByPhase}
						allItemsByPhase={allItemsByPhase}
						windowStart={windowStart}
						days={days}
						today={today}
						links={dependencies.links}
						onOpenItem={onOpenItem}
						onReschedule={onReschedule}
					/>
				)}
			</div>
		</>
	);
}
