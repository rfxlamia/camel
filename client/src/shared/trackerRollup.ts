import type { TrackerItem, TrackerPhase, TrackerProject } from "../types";
import { todayISODate } from "./boardViewUtils";

export type RollupResult =
	| { kind: "percent"; completed: number; total: number; ratio: number }
	| { kind: "no-active-work" }
	| { kind: "no-tasks" };

export function isCompleted(item: Pick<TrackerItem, "status">): boolean {
	return item.status.category === "completed";
}

export function isCanceled(item: Pick<TrackerItem, "status">): boolean {
	return item.status.category === "canceled";
}

/** Anything with a status; a Subtask also names its parent Task. */
type Countable = Pick<TrackerItem, "status"> & { parent?: unknown };

/**
 * Completed Tasks over Tasks that are not canceled. A Subtask never counts
 * beside its Task (#408).
 */
export function rollup(allItems: Countable[]): RollupResult {
	const items = allItems.filter((item) => !item.parent);
	if (items.length === 0) {
		return { kind: "no-tasks" };
	}

	const active = items.filter((item) => !isCanceled(item));
	if (active.length === 0) {
		return { kind: "no-active-work" };
	}

	const completed = active.filter(isCompleted).length;
	const total = active.length;
	return {
		kind: "percent",
		completed,
		total,
		ratio: completed / total,
	};
}

function lateOn(item: TrackerItem, today: string): boolean {
	if (item.endDate == null) return false;
	if (isCompleted(item) || isCanceled(item)) return false;
	return item.endDate < today;
}

export function isTaskOverdue(item: TrackerItem): boolean {
	return lateOn(item, todayISODate());
}

export function deriveBounds(items: TrackerItem[]): {
	startDate: string | null;
	endDate: string | null;
} {
	const startDates = items
		.map((item) => item.startDate)
		.filter((d): d is string => d != null);
	const endDates = items
		.map((item) => item.endDate)
		.filter((d): d is string => d != null);

	const startDate =
		startDates.length > 0
			? startDates.reduce((min, d) => (d < min ? d : min))
			: null;
	const endDate =
		endDates.length > 0
			? endDates.reduce((max, d) => (d > max ? d : max))
			: null;

	return { startDate, endDate };
}

export function phaseBounds(
	phase: TrackerPhase,
	items: TrackerItem[],
): { startDate: string | null; endDate: string | null } {
	const { startDate: derivedStart, endDate: derivedEnd } = deriveBounds(items);

	return {
		startDate: phase.startDate ?? derivedStart,
		endDate: phase.endDate ?? derivedEnd,
	};
}

export function sectionBounds(
	phase: TrackerPhase | null,
	items: TrackerItem[],
): { startDate: string | null; endDate: string | null } {
	if (phase === null) return deriveBounds(items);
	return phaseBounds(phase, items);
}

/**
 * A phase is overdue once its end date has passed and it is not completed,
 * even when all its tasks are done (#408). A completed phase is never overdue;
 * an open phase with a late task still is.
 */
export function isPhaseOverdue(
	phase: TrackerPhase,
	items: TrackerItem[],
	today: string = todayISODate(),
): boolean {
	if (phase.completedOn != null) return false;
	if (phase.endDate !== null && phase.endDate < today) return true;
	return items.some((item) => lateOn(item, today));
}

export function isProjectOverdue(
	project: TrackerProject,
	items: TrackerItem[],
): boolean {
	const projectItems = items.filter((item) => item.projectId === project.id);
	if (projectItems.some(isTaskOverdue)) return true;

	for (const phase of project.phases) {
		const phaseItems = projectItems.filter((item) => item.phaseId === phase.id);
		if (isPhaseOverdue(phase, phaseItems)) return true;
	}

	return false;
}
