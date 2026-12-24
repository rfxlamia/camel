import { TriangleAlert } from "lucide-react";
import { formatDueDate, formatDueRange } from "../../shared/boardViewUtils";
import type { RollupResult } from "../../shared/trackerRollup";
import { TrackerProgressChip } from "./TrackerProgressBar";
import { lateDays, lateText, type PhaseSchedule } from "./trackerPhaseSchedule";
import type { TrackerPhase } from "./trackerTypes";

const chip = "inline-flex items-center gap-1 text-xs";

/** What a phase's group header says beside its name: risks, schedule, progress. */
export function TrackerPhaseAside({
	phase,
	schedule,
	datesIncomplete,
	rollup,
}: {
	phase: TrackerPhase | undefined;
	schedule: PhaseSchedule | null;
	datesIncomplete: string | null;
	rollup: RollupResult;
}) {
	const forecast = schedule?.forecastEnd ?? null;
	const showForecast =
		forecast !== null && (phase?.endDate == null || forecast !== phase.endDate);
	const later =
		forecast !== null && phase?.endDate != null && forecast > phase.endDate;
	const provisional = schedule?.provisional ?? null;
	return (
		<>
			{phase?.completedOn != null && (
				<span
					data-testid="phase-completed"
					className={`${chip} mr-1.5 text-neutral-700`}
				>
					Completed {formatDueDate(phase.completedOn)}
					{lateDays(phase) > 0 ? ` (${lateText(lateDays(phase))})` : ""}
				</span>
			)}
			{schedule?.overdue && (
				<span
					data-testid="phase-overdue"
					className={`${chip} mr-1.5 text-error-600`}
				>
					<TriangleAlert size={12} aria-hidden />
					Overdue
				</span>
			)}
			{datesIncomplete && (
				<span
					title={datesIncomplete}
					data-testid="phase-dates-incomplete"
					className={`${chip} mr-1.5 text-error-600`}
				>
					<TriangleAlert size={12} aria-hidden />
					Dates incomplete
				</span>
			)}
			{provisional && (
				<span
					data-testid="phase-provisional"
					className={`${chip} mr-1.5 text-neutral-600`}
				>
					Provisional{" "}
					{formatDueRange(provisional.start, provisional.end) ??
						formatDueDate(provisional.start)}
				</span>
			)}
			{showForecast && (
				<span
					data-testid="phase-forecast"
					className={`${chip} mr-1.5 ${later ? "text-error-600" : "text-neutral-600"}`}
				>
					Forecast end {formatDueDate(forecast)}
					{later ? " (later than planned)" : ""}
				</span>
			)}
			<TrackerProgressChip rollup={rollup} />
		</>
	);
}
