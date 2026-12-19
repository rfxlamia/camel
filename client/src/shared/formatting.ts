// Display formatters shared across feature modules and pages. Kept import-free
// so re-exports through client/src/types.ts never pull a feature barrel into
// the api.ts hub (hub↔barrel cycles split module identity under vi.mock).
export type WipStatus = "unlimited" | "under" | "at" | "over";

export function wipStatus(count: number, wipLimit: number | null): WipStatus {
	if (wipLimit === null) return "unlimited";
	if (count < wipLimit) return "under";
	if (count === wipLimit) return "at";
	return "over";
}

export function formatDuration(ms: number): string {
	const hour = 60 * 60 * 1000;
	const day = 24 * hour;
	if (ms < hour) return `${Math.max(1, Math.round(ms / (60 * 1000)))}m`;
	if (ms < day) return `${(ms / hour).toFixed(1).replace(/\.0$/, "")}h`;
	return `${(ms / day).toFixed(1).replace(/\.0$/, "")}d`;
}

const COMPLETION_MONTHS = [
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

/** Viewer's local completion time: "19 Dec 2026, 15:00". Null when missing. */
export function formatCompletionInstant(iso: string | null): string | null {
	if (iso === null || iso.trim() === "") return null;
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return null;
	const hours = String(date.getHours()).padStart(2, "0");
	const minutes = String(date.getMinutes()).padStart(2, "0");
	return `${date.getDate()} ${COMPLETION_MONTHS[date.getMonth()]} ${date.getFullYear()}, ${hours}:${minutes}`;
}

export function formatRelativeTime(iso: string): string {
	const ms = Date.now() - new Date(iso).getTime();
	const minute = 60 * 1000;
	const hour = 60 * minute;
	const day = 24 * hour;
	if (ms < minute) return "just now";
	if (ms < hour) return `${Math.floor(ms / minute)}m ago`;
	if (ms < day) return `${Math.floor(ms / hour)}h ago`;
	return `${Math.floor(ms / day)}d ago`;
}

export const TEMPLATE_NAMES: Record<string, string> = {
	"research-report": "Research & Report",
	"status-report": "Status Report",
};

export function templateName(templateId: string): string {
	return TEMPLATE_NAMES[templateId] ?? templateId;
}
