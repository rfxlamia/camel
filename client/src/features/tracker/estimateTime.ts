/** Known minutes, and how many parts have none; null when no part is known. */
export interface Estimate {
	minutes: number | null;
	missing: number;
}

const MAX_HOURS = 9999;

/** "0m", "45m", "2h" or "2h 30m". */
export function formatMinutes(minutes: number): string {
	const hours = Math.floor(minutes / 60);
	const rest = minutes % 60;
	if (hours === 0) return `${rest}m`;
	return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

/** An estimate in words that never hides what is unknown. */
export function formatEstimate({ minutes, missing }: Estimate): string {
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
