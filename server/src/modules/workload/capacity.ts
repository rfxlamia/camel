/**
 * Team capacity and effort spreading (#414), pure. Dates are "YYYY-MM-DD"
 * calendar days, computed in UTC so no time zone can shift them. The product
 * has no working calendar: Monday to Friday work, and weeks start on Monday.
 */

export type IsoDate = string;

/** Both ends included. */
export interface Period {
	from: IsoDate;
	to: IsoDate;
}

export interface AvailabilityException {
	startDate: IsoDate;
	endDate: IsoDate;
	/** Available minutes per working day; 0 = away. */
	dailyMinutes: number;
}

export interface Capacity {
	/** null = not configured, which is not 0. */
	capacityMinutes: number | null;
	unavailable: boolean;
}

const DAY_MS = 86_400_000;

const toMs = (date: IsoDate) => Date.parse(`${date}T00:00:00Z`);
const toDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const weekday = (date: IsoDate) => new Date(toMs(date)).getUTCDay();

export function addDays(date: IsoDate, days: number): IsoDate {
	return toDate(toMs(date) + days * DAY_MS);
}

/** The Monday to Sunday that holds `date`. */
export function weekOf(date: IsoDate): Period {
	const from = addDays(date, -((weekday(date) + 6) % 7));
	return { from, to: addDays(from, 6) };
}

export function workingDays({ from, to }: Period): IsoDate[] {
	const days: IsoDate[] = [];
	for (let day = from; day <= to; day = addDays(day, 1)) {
		const n = weekday(day);
		if (n !== 0 && n !== 6) days.push(day);
	}
	return days;
}

/** Monday to Friday days in `period`, without listing them. */
export function countWorkingDays({ from, to }: Period): number {
	// 1970-01-05 was a Monday: count the working days since then.
	const before = (date: IsoDate) => {
		const days = (toMs(date) - toMs("1970-01-05")) / DAY_MS;
		const weeks = Math.floor(days / 7);
		return weeks * 5 + Math.min(days - weeks * 7, 5);
	};
	return Math.max(0, before(addDays(to, 1)) - before(from));
}

/** The lowest exception on each covered working day of `period`. */
function exceptionDays(
	exceptions: AvailabilityException[],
	period: Period,
): Map<IsoDate, number> {
	const lowest = new Map<IsoDate, number>();
	for (const e of exceptions) {
		const covered = {
			from: e.startDate > period.from ? e.startDate : period.from,
			to: e.endDate < period.to ? e.endDate : period.to,
		};
		if (covered.from > covered.to) continue;
		for (const day of workingDays(covered)) {
			lowest.set(
				day,
				Math.min(lowest.get(day) ?? e.dailyMinutes, e.dailyMinutes),
			);
		}
	}
	return lowest;
}

/**
 * What a member can work in `period`: each working day is a fifth of the weekly
 * hours, lowered to the lowest exception that covers it. Without weekly hours
 * it is unknown, unless every working day is marked away. Only the exception
 * days are walked, so a long period costs no more than a short one.
 */
export function capacityFor(
	weeklyMinutes: number | null,
	exceptions: AvailabilityException[],
	period: Period,
): Capacity {
	const days = countWorkingDays(period);
	const lowest = [...exceptionDays(exceptions, period).values()];
	const plain = days - lowest.length;
	const daily = weeklyMinutes === null ? null : weeklyMinutes / 5;
	if (daily === null) {
		const away = days > 0 && plain === 0 && lowest.every((m) => m === 0);
		return { capacityMinutes: away ? 0 : null, unavailable: away };
	}
	const total = lowest.reduce(
		(sum, minutes) => sum + Math.min(daily, minutes),
		daily * plain,
	);
	return {
		// A little capacity must not round down to none.
		capacityMinutes: total > 0 ? Math.max(1, Math.round(total)) : 0,
		unavailable: days > 0 && total === 0,
	};
}
