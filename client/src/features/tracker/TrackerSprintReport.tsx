import { buttonSecondaryClass } from "../../shared/atomClasses";
import { formatMinutes } from "./estimateTime";
import { SprintStats } from "./SprintStats";
import TrackerProgressBar from "./TrackerProgressBar";
import { TrackerSprintCapacity } from "./TrackerSprintCapacity";
import { TrackerSprintHealth } from "./TrackerSprintHealth";
import type { SprintReport } from "./trackerSprintApi";
import { useSprintReport } from "./useSprintReport";

const days = (count: number) => `${count} ${count === 1 ? "day" : "days"}`;

function Progress({ progress }: { progress: SprintReport["progress"] }) {
	const { eligible, completed, percent } = progress;
	if (percent === null) {
		return <p className="text-muted text-sm">No tasks to measure yet.</p>;
	}
	return (
		<div className="flex max-w-md flex-col gap-1">
			<p className="text-content text-sm tabular-nums">
				{completed} of {eligible} {eligible === 1 ? "task" : "tasks"} done
			</p>
			{/* The server rounds down; the bar must show the same number. */}
			<TrackerProgressBar
				rollup={{
					kind: "percent",
					completed,
					total: eligible,
					ratio: percent / 100,
				}}
			/>
		</div>
	);
}

/** Time, not a count of Tasks; what is unknown shows beside it. */
function Effort({ effort }: { effort: NonNullable<SprintReport["effort"]> }) {
	const { doneMinutes, totalMinutes, missing, percent } = effort;
	return (
		<div className="flex flex-wrap gap-x-3 gap-y-1 text-sm tabular-nums">
			<p className="text-content">
				{totalMinutes === null
					? "Nothing estimated yet"
					: `Estimated effort done: ${formatMinutes(doneMinutes)} of ${formatMinutes(totalMinutes)}${percent === null ? "" : ` (${percent}%)`}`}
			</p>
			{missing > 0 && (
				<p className="text-muted">
					{missing} {missing === 1 ? "task" : "tasks"} not fully estimated
				</p>
			)}
		</div>
	);
}

/** Beside the progress, never part of it. */
function Commitment({
	commitment,
}: {
	commitment: SprintReport["commitment"];
}) {
	const { committed, completed, canceled, removed, added } = commitment;
	const parts = [
		`Committed at start: ${committed} ${committed === 1 ? "task" : "tasks"}`,
		committed > 0 && `${completed} done`,
		canceled > 0 && `${canceled} canceled`,
		removed > 0 && `${removed} removed`,
		added > 0 && `${added} added since`,
	];
	return (
		<p className="text-muted text-xs tabular-nums">
			{parts.filter(Boolean).join(" · ")}
		</p>
	);
}

/** How far the running sprint is (#411), under its heading on Planning. */
export function TrackerSprintReport({
	workspaceId,
	sprintId,
	signals,
	showCapacity = true,
	reportView,
	dates,
	name,
}: {
	showCapacity?: boolean;
	reportView?: boolean;
	dates?: string | null;
	/** The sprint's name, which heads the Reports summary. */
	name?: string;
	workspaceId: number;
	sprintId: number;
	/** What the figures depend on; a change loads them again. */
	signals: readonly unknown[];
}) {
	const { report, failed, retry } = useSprintReport(
		workspaceId,
		sprintId,
		signals,
	);
	if (failed) {
		return (
			<div role="alert" className="mt-2 flex flex-wrap items-center gap-3">
				<p className="text-error-700 text-sm">
					Couldn't load the sprint's progress.
				</p>
				<button
					type="button"
					aria-label="Try again to load the sprint progress"
					onClick={retry}
					className={`${buttonSecondaryClass} any-pointer-coarse:min-h-11`}
				>
					Try again
				</button>
			</div>
		);
	}
	if (!report) return null;
	const { remaining, overdueBy } = report.days;
	const timeLeft =
		overdueBy > 0 ? `Overdue by ${days(overdueBy)}` : `${days(remaining)} left`;
	if (reportView) {
		const { progress, effort } = report;
		return (
			<SprintStats name={name ?? ""} dates={dates} report={report}>
				{effort && progress.eligible > 0 && effort.totalMinutes !== null && (
					<Effort effort={effort} />
				)}
			</SprintStats>
		);
	}
	return (
		<div className="mt-2 flex flex-col gap-2 border-line border-t pt-2">
			<TrackerSprintHealth
				health={report.health}
				donePercent={report.progress.percent}
			/>
			<p className="font-semibold text-content text-sm tabular-nums">
				{timeLeft}
			</p>
			<Progress progress={report.progress} />
			<Commitment commitment={report.commitment} />
			{report.effort && report.progress.eligible > 0 && (
				<Effort effort={report.effort} />
			)}
			{showCapacity && <TrackerSprintCapacity capacity={report.capacity} />}
		</div>
	);
}
