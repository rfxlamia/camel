const WEEK_HOURS = 168;

export type ParsedHours = { ok: true; minutes: number | null } | { ok: false };

/** Hours typed by a person, comma or dot decimal. Empty means not configured. */
export function parseHours(text: string): ParsedHours {
	const value = text.trim().replace(",", ".");
	if (value === "") return { ok: true, minutes: null };
	if (!/^(\d+(\.\d+)?|\.\d+)$/.test(value)) return { ok: false };
	const hours = Number(value);
	if (hours > WEEK_HOURS) return { ok: false };
	return { ok: true, minutes: Math.round(hours * 60) };
}

/** 90 -> "1.5 h". */
export function formatHours(minutes: number): string {
	return `${Math.round((minutes / 60) * 100) / 100} h`;
}
