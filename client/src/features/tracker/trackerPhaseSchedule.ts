import { dayDiff } from "../../shared/gantt/ganttDates";
import {
	deriveBounds,
	isCanceled,
	isPhaseOverdue,
} from "../../shared/trackerRollup";
import { itemDates } from "./trackerTimelineModel";
import type { TrackerPhase, WorkItem } from "./trackerTypes";

export interface PhaseSchedule {
	/** The latest end among the phase's scheduled Tasks; none once it is completed. */
	forecastEnd: string | null;
	/** The Tasks' span, with a planned side kept, when the phase lacks a date. */
	provisional: { start: string; end: string } | null;
	overdue: boolean;
}

/**
 * What the Timeline says about a phase's schedule (#408). The forecast counts
 * every scheduled Task that is not canceled, finished ones included, so a Task
 * that ran late still moves the end. Known conflicts between tasks are not
 * modelled yet.
 */
export function phaseSchedule(
	phase: TrackerPhase,
	items: WorkItem[],
	today: string,
): PhaseSchedule {
	const overdue = isPhaseOverdue(phase, items, today);
	if (phase.completedOn != null) {
		return { forecastEnd: null, provisional: null, overdue };
	}
	const scheduled = items.filter(
		(item) => !item.parent && !isCanceled(item) && itemDates(item) !== null,
	);
	if (scheduled.length === 0) {
		return { forecastEnd: null, provisional: null, overdue };
	}
	const span = deriveBounds(
		scheduled.map((item) => {
			const dates = itemDates(item)!;
			return { ...item, startDate: dates.start, endDate: dates.end };
		}),
	);
	const hasBoth = phase.startDate !== null && phase.endDate !== null;
	return {
		forecastEnd: span.endDate,
		provisional:
			hasBoth || span.startDate === null || span.endDate === null
				? null
				: {
						start: phase.startDate ?? span.startDate,
						end: phase.endDate ?? span.endDate,
					},
		overdue,
	};
}

/** Whole days a completed phase finished after its planned end; 0 if on time. */
export function lateDays(phase: TrackerPhase): number {
	if (phase.completedOn == null || phase.endDate === null) return 0;
	return Math.max(0, dayDiff(phase.endDate, phase.completedOn));
}

export const lateText = (days: number) =>
	`${days} ${days === 1 ? "day" : "days"} late`;
