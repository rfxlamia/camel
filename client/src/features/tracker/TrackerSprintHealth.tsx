import { tagClass } from "../../shared/atomClasses";
import type { SprintReport } from "./trackerSprintApi";

type Health = SprintReport["health"];

export const SPRINT_HEALTH: Record<
	Health["state"],
	{ label: string; tone: string }
> = {
	on_track: { label: "On track", tone: "bg-success-100 text-success-900" },
	at_risk: { label: "At risk", tone: "bg-warning-100 text-warning-900" },
	off_track: { label: "Off track", tone: "bg-error-100 text-error-900" },
	insufficient_data: {
		label: "Insufficient data",
		tone: "bg-neutral-100 text-neutral-700",
	},
};

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

function pace(gap: number) {
	if (gap === 0) return "On pace";
	return `${count(Math.abs(gap), "point")} ${gap > 0 ? "behind" : "ahead"}`;
}

/** What the state rests on. The days left or overdue show beside it. */
function evidence(health: Health, donePercent: number | null): string {
	const { timePercent, gap, openTasks, overloaded } = health;
	const parts = [
		`Time passed ${timePercent}%`,
		donePercent !== null && `Tasks done ${donePercent}%`,
		gap !== null && pace(gap),
		gap === null
			? "No eligible tasks to judge by"
			: count(openTasks, "open task"),
		overloaded.length > 0 && `Overloaded: ${overloaded.join(", ")}`,
	];
	return parts.filter(Boolean).join(" · ");
}

/** Calculated by the server (#411); nobody sets it. */
export function TrackerSprintHealth({
	health,
	donePercent,
}: {
	health: Health;
	donePercent: number | null;
}) {
	const { label, tone } = SPRINT_HEALTH[health.state];
	return (
		<div className="flex flex-wrap items-center gap-x-2 gap-y-1">
			<span className="sr-only">Sprint health:</span>
			<span className={`${tagClass} ${tone}`}>{label}</span>
			<p className="text-muted text-xs tabular-nums">
				{evidence(health, donePercent)}
			</p>
		</div>
	);
}
