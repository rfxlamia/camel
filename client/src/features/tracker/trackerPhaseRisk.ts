import { formatDueDate } from "../../shared/boardViewUtils";
import { isCanceled, isCompleted } from "../../shared/trackerRollup";
import { itemDates } from "./trackerTimelineModel";
import type { TrackerDependency, TrackerPhase, WorkItem } from "./trackerTypes";

const isClosed = (item: WorkItem) => isCompleted(item) || isCanceled(item);

/** A phase needs both dates to be scheduled; one day (start = end) is complete. */
export function phaseDatesIncomplete(phase: TrackerPhase): string | null {
	return phase.startDate === null || phase.endDate === null
		? "Dates incomplete: set a start and an end date."
		: null;
}

/**
 * Why a task's dates leave its phase's own dates. A phase with one date checks
 * that side only. Closed tasks and Subtasks (which follow their Task) never
 * flag.
 */
export function taskOutsidePhase(
	item: WorkItem,
	phase: TrackerPhase | undefined,
): string | null {
	if (!phase || item.parent || isClosed(item)) return null;
	const dates = itemDates(item);
	if (!dates) return null;
	if (phase.startDate && dates.start < phase.startDate) {
		return `Starts before the phase (${formatDueDate(phase.startDate)})`;
	}
	if (phase.endDate && dates.end > phase.endDate) {
		return `Ends after the phase (${formatDueDate(phase.endDate)})`;
	}
	return null;
}

/**
 * Names the unfinished tasks a task waits for through its finish-to-start
 * links. A completed or canceled predecessor no longer holds it up. An early
 * start the team confirmed (#406) is not modelled here.
 */
export function taskHeldUp(
	item: WorkItem,
	itemsById: Map<number, WorkItem>,
	links: TrackerDependency[],
): string | null {
	if (isClosed(item)) return null;
	const waiting = links
		.filter((link) => link.successorId === item.id)
		.map((link) => itemsById.get(link.predecessorId))
		.filter((p): p is WorkItem => p !== undefined && !isClosed(p));
	if (waiting.length === 0) return null;
	return `Waiting for ${waiting.map((p) => `${p.key} ${p.title}`).join(", ")}`;
}

/**
 * The risks to show for one task, in a stable order. A date conflict (shown
 * separately) already names the predecessors, so "held up" yields to it.
 */
export function taskRisks(
	item: WorkItem,
	phase: TrackerPhase | undefined,
	itemsById: Map<number, WorkItem>,
	links: TrackerDependency[],
	hasDateConflict: boolean,
): string[] {
	return [
		taskOutsidePhase(item, phase),
		hasDateConflict ? null : taskHeldUp(item, itemsById, links),
	].filter((risk): risk is string => risk !== null);
}
