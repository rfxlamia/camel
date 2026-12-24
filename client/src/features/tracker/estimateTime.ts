import { isCanceled } from "../../shared/trackerRollup";
import type { EstimateFigures, WorkItem } from "./trackerTypes";

const MAX_HOURS = 9999;
export const MAX_MINUTES = MAX_HOURS * 60 + 59;

/** "0m", "45m", "2h" or "2h 30m". */
export function formatMinutes(minutes: number): string {
	const hours = Math.floor(minutes / 60);
	const rest = minutes % 60;
	if (hours === 0) return `${rest}m`;
	return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

/** An estimate in words that never hides what is unknown. */
export function formatEstimate({ minutes, missing }: EstimateFigures): string {
	if (minutes === null) return "Not estimated";
	if (missing === 0) return formatMinutes(minutes);
	return `${formatMinutes(minutes)} so far, ${missing} not estimated`;
}

/** What the Hours and Minutes fields hold, or why it is not a time. */
export function readTime(
	hours: string,
	minutes: string,
): { minutes: number } | { error: string } {
	const [h, m] = [hours.trim(), minutes.trim()];
	if (h === "" && m === "") return { error: "Enter hours or minutes." };
	if (!/^\d*$/.test(h) || Number(h) > MAX_HOURS)
		return { error: "Enter whole hours from 0 to 9999." };
	if (!/^\d*$/.test(m) || Number(m) > 59)
		return { error: "Enter whole minutes from 0 to 59." };
	return { minutes: Number(h) * 60 + Number(m) };
}

/** Equal parts; minutes left over go one each to the first, as on the server. */
export function divideEqually(total: number, count: number): number[] {
	const each = Math.floor(total / count);
	return Array.from({ length: count }, (_, i) =>
		i < total % count ? each + 1 : each,
	);
}

/** An item's own estimate; one that has not been read yet is unknown. */
export const itemEstimate = ({ estimate }: WorkItem): EstimateFigures =>
	estimate ?? { minutes: null, missing: 1 };

/** The known time of these Tasks, and how many lack some; no canceled ones. */
export function describeTotal(items: readonly WorkItem[]): string {
	const estimates = items
		.filter((item) => !isCanceled(item))
		.map((item) => itemEstimate(item));
	const known = estimates.flatMap(({ minutes }) => minutes ?? []);
	if (known.length === 0) return "Nothing estimated";
	return formatTotal(
		known.reduce((sum, minutes) => sum + minutes, 0),
		estimates.filter(({ missing }) => missing > 0).length,
	);
}

function formatTotal(minutes: number, lacking: number): string {
	const total = formatMinutes(minutes);
	return lacking > 0 ? `${total}, ${lacking} not fully estimated` : total;
}

/** A total of an ended sprint; `missing` counts the Tasks that lack some. */
export function describeEndedTotal({
	minutes,
	missing,
}: EstimateFigures): string {
	if (minutes !== null) return formatTotal(minutes, missing);
	if (missing === 0) return "Nothing estimated";
	return `Nothing estimated in ${missing} ${missing === 1 ? "task" : "tasks"}`;
}

/** A Task's estimate in an ended sprint, and what it became there. */
export function describeEndedEstimate(
	from: EstimateFigures,
	to: EstimateFigures,
): string {
	const [first, last] = [formatEstimate(from), formatEstimate(to)];
	const start = from.minutes === null ? first : `Estimate ${first}`;
	if (first === last) return start;
	return `${start}; later ${to.minutes === null ? "not estimated" : last}`;
}
