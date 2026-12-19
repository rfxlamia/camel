import { validDateOnly } from "../../shared/workspaceDates";

export type CompletionPreset =
	| "semua"
	| "hari-ini"
	| "kemarin"
	| "minggu-ini"
	| "rentang";

export interface CompletionSelection {
	preset: CompletionPreset;
	start?: string | null;
	end?: string | null;
}

export type CompletionWindow =
	| { kind: "open" }
	| { kind: "empty" }
	| { kind: "bounded"; start: Date; end: Date };

function startOfLocalDay(date: Date): Date {
	return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

// Calendar fields, not a 24h add, so a 23h or 25h local day still ends at
// the next local midnight.
function nextLocalMidnight(date: Date): Date {
	const copy = new Date(date.getTime());
	copy.setDate(copy.getDate() + 1);
	copy.setHours(0, 0, 0, 0);
	return copy;
}

function localDay(iso: string | null | undefined): Date | null {
	if (!iso) return null;
	const valid = validDateOnly(iso);
	if (!valid) return null;
	const [year, month, day] = valid.split("-").map(Number);
	return new Date(year, month - 1, day);
}

function bounded(start: Date, end: Date): CompletionWindow {
	return { kind: "bounded", start, end };
}

export function completionWindow(
	selection: CompletionSelection,
	now: Date,
): CompletionWindow {
	if (selection.preset === "semua") return { kind: "open" };

	if (selection.preset === "hari-ini") {
		return bounded(startOfLocalDay(now), nextLocalMidnight(now));
	}

	if (selection.preset === "kemarin") {
		const end = startOfLocalDay(now);
		const start = new Date(end.getTime());
		start.setDate(start.getDate() - 1);
		return bounded(start, end);
	}

	if (selection.preset === "minggu-ini") {
		const start = startOfLocalDay(now);
		start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
		return bounded(start, nextLocalMidnight(now));
	}

	const start = localDay(selection.start);
	const endDay = localDay(selection.end);
	if (!start || !endDay) return { kind: "open" };
	if (start.getTime() > endDay.getTime()) return { kind: "empty" };
	return bounded(start, nextLocalMidnight(endDay));
}

export function doneAtInWindow(
	doneAt: string | null,
	window: CompletionWindow,
): boolean {
	if (window.kind === "open") return true;
	if (window.kind === "empty") return false;
	if (doneAt == null) return false;
	const instant = new Date(doneAt).getTime();
	if (Number.isNaN(instant)) return false;
	return instant >= window.start.getTime() && instant < window.end.getTime();
}
