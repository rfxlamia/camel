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
	progress = true,
	testIdPrefix = "phase",
}: {
	phase: TrackerPhase | undefined;
	schedule: PhaseSchedule | null;
	datesIncomplete: string | null;
	rollup: RollupResult;
	/** False leaves out the progress chip (the Timeline band shows only risks). */
	progress?: boolean;
	/** Tells the sidebar copy from the Timeline band copy in tests. */
	testIdPrefix?: string;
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
					data-testid={`${testIdPrefix}-completed`}
					className={`${chip} mr-1.5 text-neutral-700`}
				>
					Completed {formatDueDate(phase.completedOn)}
					{lateDays(phase) > 0 ? ` (${lateText(lateDays(phase))})` : ""}
				</span>
			)}
			{schedule?.overdue && (
				<span
					data-testid={`${testIdPrefix}-overdue`}
					className={`${chip} mr-1.5 text-error-700`}
				>
					<TriangleAlert size={12} aria-hidden />
					Overdue
				</span>
			)}
			{datesIncomplete && (
				<span
					title={datesIncomplete}
					data-testid={`${testIdPrefix}-dates-incomplete`}
					className={`${chip} mr-1.5 text-error-700`}
				>
					<TriangleAlert size={12} aria-hidden />
					Dates incomplete
				</span>
			)}
			{provisional && (
				<span
					data-testid={`${testIdPrefix}-provisional`}
					className={`${chip} mr-1.5 text-neutral-700`}
				>
					Provisional{" "}
					{formatDueRange(provisional.start, provisional.end) ??
						formatDueDate(provisional.start)}
				</span>
			)}
			{showForecast && (
				<span
					data-testid={`${testIdPrefix}-forecast`}
					className={`${chip} mr-1.5 ${later ? "text-error-700" : "text-neutral-700"}`}
				>
					Forecast end {formatDueDate(forecast)}
					{later ? " (later than planned)" : ""}
				</span>
			)}
			{progress && <TrackerProgressChip rollup={rollup} />}
		</>
	);
}
