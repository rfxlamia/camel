import type { Card } from "../types";

const MONTHS = [
	"Jan",
	"Feb",
	"Mar",
	"Apr",
	"May",
	"Jun",
	"Jul",
	"Aug",
	"Sep",
	"Oct",
	"Nov",
	"Dec",
];

export function isCardDone(card: Pick<Card, "doneAt">): boolean {
	return card.doneAt !== null;
}

/** Today as a "YYYY-MM-DD" calendar string in the user's local timezone. */
export function todayISODate(): string {
	const d = new Date();
	const m = String(d.getMonth() + 1).padStart(2, "0");
	const day = String(d.getDate()).padStart(2, "0");
	return `${d.getFullYear()}-${m}-${day}`;
}

/** "2026-06-21" → "Jun 21". Parsed from the string to avoid timezone shifts. */
export function formatDueDate(iso: string): string {
	const [, m, d] = iso.split("-").map(Number);
	return `${MONTHS[m - 1]} ${d}`;
}

/** "Dec 8 – Dec 10", or one day when only one is set or both match. */
export function formatDueRange(
	start: string | null,
	end: string | null,
): string | null {
	if (start && end && start !== end) {
		return `${formatDueDate(start)} – ${formatDueDate(end)}`;
	}
	const day = start ?? end;
	return day ? formatDueDate(day) : null;
}

/** Initials for the assignee avatar: "Jane Doe" → "JD", "cher" → "CH". */
export { initials as assigneeInitials } from "./UserAvatar";

export function isDueOverdue(card: Card): boolean {
	if (card.dueDate === null) return false;
	if (isCardDone(card)) return false;
	// Date-only string compare is valid because ISO "YYYY-MM-DD" sorts lexically.
	return card.dueDate < todayISODate();
}
