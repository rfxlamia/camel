import type { ComponentProps } from "react";
import { api } from "../../api";
import { ApiError } from "../../shared/apiRequest";
import { formatDueDate } from "../../shared/boardViewUtils";
import { GanttWindowControls, useGanttWindow } from "../../shared/gantt";
import { refusalReason } from "./projectSaveError";
import { TimelineLinks } from "./TimelineLinks";
import { TimelineMenu } from "./TimelineMenu";
import { TrackerBaselines } from "./TrackerBaselines";
import { TrackerPhaseForm } from "./TrackerPhaseForm";
import { TrackerTimeline } from "./TrackerTimeline";
import { TrackerTimelineEmpty } from "./TrackerTimelineEmpty";
import type { TrackerProject, WorkItem } from "./trackerTypes";
import { useProjectDependencies } from "./useProjectDependencies";

export function TrackerTimelinePanel({
	userId,
	workspaceId,
	project,
	itemsByPhase,
	allItemsByPhase,
	onOpenItem,
	onSchedule,
	undoSchedule,
	onReschedule,
	onReload,
	onAddTask,
}: {
	undoSchedule?: (() => void) | null;
	userId?: number;
	workspaceId: number;
	project: TrackerProject;
	itemsByPhase: Map<number | null, WorkItem[]>;
	/** Reloads the project so the new phase shows. */
	onReload: () => Promise<unknown>;
	/** Starts the first Task from an empty project. */
	onAddTask: () => void;
} & Pick<
	ComponentProps<typeof TrackerTimeline>,
	"onSchedule" | "allItemsByPhase" | "onOpenItem" | "onReschedule"
>) {
	const controls = useGanttWindow(userId);
	const { days, today, windowStart, windowEnd, jump } = controls;
	const label = (date: string) =>
		days > 28
			? `${formatDueDate(date)}, ${date.slice(0, 4)}`
			: formatDueDate(date);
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
			<TrackerBaselines
				navigation={
					<GanttWindowControls
						compact
						controls={controls}
						range={
							<TimelineMenu
								label="Jump to date"
								title="Jump to date"
								trigger={`${label(windowStart)} to ${label(windowEnd)}`}
							>
								{(close) => (
									<form
										className="flex items-center gap-2"
										onSubmit={(e) => {
											e.preventDefault();
											const date = new FormData(e.currentTarget).get("date");
											if (typeof date === "string" && date) {
												jump(date);
												close();
											}
										}}
									>
										<input
											type="date"
											name="date"
											aria-label="Go to date"
											required
											min="1000-01-01"
											max="9998-12-31"
											defaultValue={controls.anchor?.date ?? today}
											className="min-h-9 min-w-0 flex-1 px-2"
										/>
										<button
											type="submit"
											className="min-h-9 px-2 font-semibold text-primary-700"
										>
											Go
										</button>
									</form>
								)}
							</TimelineMenu>
						}
					/>
				}
				phaseForm={(close) => (
					<TrackerPhaseForm
						canAdd={canManage}
						onClose={close}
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
							jump(startDate);
						}}
					/>
				)}
				key={project.id}
				workspaceId={workspaceId}
				project={project}
				itemsByPhase={allItemsByPhase ?? itemsByPhase}
				onReload={onReload}
			/>
			{errors.map((error) => (
				<p
					key={error}
					role="alert"
					className="col-span-full px-4 text-error-700 text-sm md:px-6"
				>
					{error}
				</p>
			))}
			{undoSchedule && (
				<div
					role="status"
					className="fixed bottom-6 left-1/2 z-40 flex -translate-x-1/2 items-center gap-4 rounded-lg bg-ink px-4 py-2 text-sm text-white shadow-lg"
				>
					Schedule updated
					<button
						type="button"
						className="min-h-8 font-semibold underline underline-offset-4"
						onClick={undoSchedule}
					>
						Undo
					</button>
				</div>
			)}
			<div className="col-span-full min-w-0">
				{empty ? (
					<TrackerTimelineEmpty canManage={canManage} onAddTask={onAddTask} />
				) : (
					<TimelineLinks
						key={`${project.id}:${windowStart}:${days}`}
						links={dependencies.links}
						add={
							dependencies.loaded && !dependencies.error && !project.archivedAt
								? dependencies.add
								: undefined
						}
					>
						<TrackerTimeline
							focusDate={controls.anchor ?? today}
							project={project}
							itemsByPhase={itemsByPhase}
							allItemsByPhase={allItemsByPhase}
							windowStart={windowStart}
							days={days}
							today={today}
							links={dependencies.links}
							onOpenItem={onOpenItem}
							onSchedule={onSchedule}
							onReschedule={onReschedule}
						/>
					</TimelineLinks>
				)}
			</div>
		</>
	);
}
