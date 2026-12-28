import { buttonSecondaryClass } from "../../shared/atomClasses";
import { formatMinutes } from "./estimateTime";
import TrackerProgressBar from "./TrackerProgressBar";
import { TrackerSprintCapacity } from "./TrackerSprintCapacity";
import { SPRINT_HEALTH, TrackerSprintHealth } from "./TrackerSprintHealth";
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

function PaceBar({
	label,
	value,
	color,
}: {
	label: string;
	value: number;
	color: string;
}) {
	return (
		<div>
			<div className="mb-1.5 flex justify-between gap-2">
				<span>{label}</span>
				<span className="font-medium tabular-nums">{value}%</span>
			</div>
			<div
				className="h-2 overflow-hidden rounded-full bg-neutral-200"
				aria-hidden
			>
				<div
					className={`h-full rounded-full ${color}`}
					style={{ width: `${value}%` }}
				/>
			</div>
		</div>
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
}: {
	showCapacity?: boolean;
	reportView?: boolean;
	dates?: string | null;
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
		const { health, progress, commitment, effort } = report;
		const { label, tone } = SPRINT_HEALTH[health.state];
		return (
			<div className="mt-1 grid gap-3">
				<div className="flex flex-wrap items-center gap-x-4 text-label">
					<span>{dates}</span>
					<strong className="font-semibold text-strong">{timeLeft}</strong>
				</div>
				<div className="flex flex-wrap items-center gap-2">
					<span className={`rounded-sm px-2 py-1 font-semibold ${tone}`}>
						<span className="sr-only">Sprint health: </span>
						{label}
					</span>
					{progress.percent === null ? (
						"No tasks to measure yet."
					) : (
						<span>
							{health.openTasks} {health.openTasks === 1 ? "task" : "tasks"}{" "}
							remaining
						</span>
					)}
				</div>
				{health.overloaded.length > 0 && (
					<p className="text-label wrap-anywhere">
						Overloaded: {health.overloaded.join(", ")}
					</p>
				)}
				<PaceBar
					label="Time elapsed"
					value={health.timePercent}
					color="bg-ink"
				/>
				{progress.percent !== null && (
					<PaceBar
						label={`${progress.completed} of ${progress.eligible} ${progress.eligible === 1 ? "task" : "tasks"} done`}
						value={progress.percent}
						color="bg-success-500"
					/>
				)}
				{commitment.added || commitment.removed || commitment.canceled ? (
					<p className="text-label">
						{[
							`${commitment.completed} of ${commitment.committed} original tasks done`,
							commitment.added && `${commitment.added} added`,
							commitment.removed && `${commitment.removed} removed`,
							commitment.canceled && `${commitment.canceled} canceled`,
						]
							.filter(Boolean)
							.join(", ")}
					</p>
				) : null}
				{effort &&
					progress.eligible > 0 &&
					(effort.totalMinutes === null ? (
						<p className="text-label">
							{effort.missing}{" "}
							{effort.missing === 1 ? "task needs" : "tasks need"} an estimate
						</p>
					) : (
						<Effort effort={effort} />
					))}
			</div>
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
