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

/**
 * What a member can work in `period`: each working day is a fifth of the weekly
 * hours, lowered to the lowest exception that covers it. Without weekly hours
 * it is unknown, unless every working day is marked away.
 */
export function capacityFor(
	weeklyMinutes: number | null,
	exceptions: AvailabilityException[],
	period: Period,
): Capacity {
	const days = workingDays(period);
	const daily = weeklyMinutes === null ? null : weeklyMinutes / 5;
	let total = 0;
	let unknown = false;
	for (const day of days) {
		let lowest: number | null = null;
		for (const e of exceptions) {
			if (e.startDate > day || e.endDate < day) continue;
			lowest = Math.min(lowest ?? e.dailyMinutes, e.dailyMinutes);
		}
		if (daily !== null) total += Math.min(daily, lowest ?? daily);
		else if (lowest !== 0) unknown = true;
	}
	if (daily === null && (unknown || days.length === 0)) {
		return { capacityMinutes: null, unavailable: false };
	}
	return {
		// A little capacity must not round down to none.
		capacityMinutes: total > 0 ? Math.max(1, Math.round(total)) : 0,
		unavailable: days.length > 0 && total === 0,
	};
}
