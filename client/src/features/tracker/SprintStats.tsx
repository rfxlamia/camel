import { Kpi } from "./ReportKpi";
import { SPRINT_HEALTH } from "./TrackerSprintHealth";
import type { SprintReport } from "./trackerSprintApi";

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

/** What the health state rests on, in words; nothing without a gap. */
function evidence(gap: number | null): string | undefined {
	if (gap === null) return undefined;
	if (gap === 0) return "Done matches time elapsed.";
	const points = count(Math.abs(gap), "percentage point");
	return `Done is ${points} ${gap < 0 ? "ahead of" : "behind"} time elapsed.`;
}

/** The running sprint as one figure in the top strip: how much is done. */
export function SprintStats({
	name,
	report,
}: {
	name: string;
	report: SprintReport;
}) {
	const { health, progress } = report;
	return (
		<Kpi
			label={name}
			value={progress.percent === null ? "—" : `${progress.percent}%`}
		>
			<span title={evidence(health.gap)}>
				<span className="sr-only">
					Sprint health: {SPRINT_HEALTH[health.state].label}.{" "}
				</span>
				{progress.percent === null
					? "No tasks to measure yet."
					: `${progress.completed} of ${count(progress.eligible, "task")} done`}
			</span>
		</Kpi>
	);
}
