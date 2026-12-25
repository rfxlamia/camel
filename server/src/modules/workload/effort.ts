/**
 * Planned effort against capacity (#414), pure: how an estimate spreads over
 * working days and how each member's week adds up. #411 reuses this.
 */
import {
	type AvailabilityException,
	addDays,
	type Capacity,
	capacityFor,
	type IsoDate,
	type Period,
	weekOf,
} from "./capacity.js";

/** What one member still has on one Task or Subtask. */
export interface EffortPart {
	userId: number;
	/** The Task or Subtask. */
	itemId: number;
	/** The Task it counts for. */
	taskId: number;
	/** That Task's current sprint. */
	sprintId: number | null;
	/** null = no estimate, which is not 0. */
	minutes: number | null;
	startDate: IsoDate | null;
	dueDate: IsoDate | null;
	sprintStartDate: IsoDate | null;
	sprintEndDate: IsoDate | null;
}

export interface CapacityInputs {
	members: { userId: number; weeklyMinutes: number | null }[];
	exceptions: (AvailabilityException & { userId: number })[];
	parts: EffortPart[];
}

export interface MemberLoad extends Capacity {
	userId: number;
	/** Share of the estimates that falls in the period. */
	plannedMinutes: number;
	/** Estimates without any date. */
	unscheduledMinutes: number;
	/** Whole estimates of open work whose dates are past. */
	overdueMinutes: number;
	/** Items without an estimate. */
	unestimated: number;
	overloaded: boolean;
}

/** A date outside these, or not a plain date, counts as no date. */
const usable = (date: IsoDate | null): date is IsoDate =>
	date !== null &&
	/^\d{4}-\d{2}-\d{2}$/.test(date) &&
	date >= "1970-01-01" &&
	date <= "2199-12-31";

const DAY_MS = 86_400_000;

/** Monday to Friday days in `period`, without listing them. */
export function countWorkingDays({ from, to }: Period): number {
	// 1970-01-05 was a Monday: count the working days since then.
	const before = (date: IsoDate) => {
		const days = (Date.parse(date) - Date.parse("1970-01-05")) / DAY_MS;
		const weeks = Math.floor(days / 7);
		return weeks * 5 + Math.min(days - weeks * 7, 5);
	};
	return Math.max(0, before(addDays(to, 1)) - before(from));
}

function windowOf(start: IsoDate | null, due: IsoDate | null): Period | null {
	const from = usable(start) ? start : null;
	const to = usable(due) ? due : null;
	if (from && to && from <= to && countWorkingDays({ from, to }) > 0) {
		return { from, to };
	}
	// One date, or a range nothing can be spread over: that date's week.
	const anchor = to ?? from;
	if (!anchor) return null;
	const monday = weekOf(anchor).from;
	const friday = addDays(monday, 4);
	return { from: monday, to: anchor > friday ? anchor : friday };
}

/** Where an estimate falls: its own dates, else its sprint's, else nowhere. */
export function spreadWindow(
	part: Pick<
		EffortPart,
		"startDate" | "dueDate" | "sprintStartDate" | "sprintEndDate"
	>,
): Period | null {
	return (
		windowOf(part.startDate, part.dueDate) ??
		windowOf(part.sprintStartDate, part.sprintEndDate)
	);
}

/** The part of `minutes`, spread over `window`, that falls in `period`. */
export function shareIn(minutes: number, window: Period, period: Period) {
	const overlap = {
		from: window.from > period.from ? window.from : period.from,
		to: window.to < period.to ? window.to : period.to,
	};
	if (overlap.from > overlap.to) return 0;
	return (minutes * countWorkingDays(overlap)) / countWorkingDays(window);
}

/** Every member's capacity and load in `period`, as seen on `today`. */
export function summarizeCapacity(
	{ members, exceptions, parts }: CapacityInputs,
	period: Period,
	today: IsoDate,
): MemberLoad[] {
	return members.map(({ userId, weeklyMinutes }) => {
		let planned = 0;
		let unscheduledMinutes = 0;
		let overdueMinutes = 0;
		let unestimated = 0;
		// Each part falls in exactly one of the four.
		for (const part of parts) {
			if (part.userId !== userId) continue;
			if (part.minutes === null) {
				unestimated += 1;
				continue;
			}
			const window = spreadWindow(part);
			if (!window) unscheduledMinutes += part.minutes;
			else if (window.to < today) overdueMinutes += part.minutes;
			else planned += shareIn(part.minutes, window, period);
		}
		const capacity = capacityFor(
			weeklyMinutes,
			exceptions.filter((e) => e.userId === userId),
			period,
		);
		const plannedMinutes = Math.round(planned);
		return {
			userId,
			...capacity,
			plannedMinutes,
			unscheduledMinutes,
			overdueMinutes,
			unestimated,
			overloaded:
				capacity.capacityMinutes !== null &&
				plannedMinutes > capacity.capacityMinutes,
		};
	});
}
