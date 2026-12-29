// #413: what the project's ended sprints finished, above their histories.
import { lazy, type ReactNode, Suspense, useId, useState } from "react";
import { api } from "../../api";
import { buttonSecondaryClass, tagClass } from "../../shared/atomClasses";
import { dayLabel } from "./burndownModel";
import { formatMinutes } from "./estimateTime";
import { InfoTip } from "./InfoTip";
import { SegmentedToggle } from "./SegmentedToggle";
import { TrendLegend } from "./TrendLegend";
import type { SprintTrends, TrendSprint } from "./trackerSprintApi";
import { useSprintFigures } from "./useSprintReport";

const Chart = lazy(() => import("./TrackerTrendChart"));

const count = (value: number, one: string) =>
	`${value} ${value === 1 ? one : `${one}s`}`;

export function doneTime(effort: TrendSprint["effort"]): string {
	if (!effort) return "Not recorded";
	const { minutes, missing } = effort;
	const known = minutes === null ? "Unknown" : formatMinutes(minutes);
	return missing ? `${known}, ${missing} not fully estimated` : known;
}

function Averages({
	average,
	time,
	reportView,
}: {
	average: SprintTrends["average"];
	reportView: boolean;
	time: boolean;
}) {
	const { sprints, tasks, timeSprints, minutes, missing } = average;
	if (tasks === null) {
		return (
			<p className="text-muted text-sm">
				No average yet: every ended sprint was ended early.
			</p>
		);
	}
	return (
		<div className="text-content text-sm tabular-nums">
			{reportView ? (
				<p className="mb-1 flex flex-wrap items-baseline gap-x-2">
					<strong className="font-semibold text-strong text-2xl">
						{tasks}
					</strong>
					<span className="font-medium text-base">
						{tasks === 1 ? "task" : "tasks"} done per sprint
					</span>
					<span className="text-muted">
						Average over {count(sprints, "sprint")}
					</span>
				</p>
			) : (
				<p>
					{`Average over ${count(sprints, "sprint")}: ${tasks} ${tasks === 1 ? "task" : "tasks"} done per sprint.`}
				</p>
			)}
			{!reportView && time && timeSprints === 0 && (
				<p className="text-muted">
					No time average: none of those sprints recorded estimates.
				</p>
			)}
			{!reportView && time && timeSprints > 0 && (
				<p>
					{`Estimated time over ${count(timeSprints, "sprint")}: ${
						minutes === null
							? "unknown"
							: `${formatMinutes(minutes)} done per sprint`
					}${missing ? `, ${count(missing, "task")} not fully estimated` : ""}.`}
				</p>
			)}
		</div>
	);
}

function Table({ data, time }: { data: SprintTrends; time: boolean }) {
	const head = "py-1 pr-3 text-left font-medium";
	const cell = "py-1 pr-3";
	return (
		<div className="overflow-x-auto">
			<table className="w-full text-xs tabular-nums">
				<caption className="sr-only">
					What each ended sprint finished, oldest first
				</caption>
				<thead>
					<tr className="text-muted">
						<th scope="col" className={head}>
							Sprint
						</th>
						<th scope="col" className={head}>
							Ended
						</th>
						<th scope="col" className={head}>
							Tasks done
						</th>
						{time && (
							<th scope="col" className={head}>
								Estimated time done
							</th>
						)}
					</tr>
				</thead>
				<tbody className="text-content">
					{data.sprints.map((sprint) => (
						<tr key={sprint.id} className="border-line border-t">
							<th scope="row" className={`${cell} text-left font-normal`}>
								<span className="wrap-anywhere">{sprint.name}</span>
								{sprint.endedEarly && (
									<span
										className={`${tagClass} ml-2 bg-neutral-100 text-neutral-700`}
									>
										Ended early
									</span>
								)}
							</th>
							<td className={`${cell} whitespace-nowrap`}>
								{dayLabel(sprint.endedDay)}
							</td>
							<td className={cell}>{sprint.completed}</td>
							{time && <td className={cell}>{doneTime(sprint.effort)}</td>}
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
}

export function TrackerSprintTrends({
	workspaceId,
	projectId,
	endedIds,
	estimatesOn,
	renderHistory,
}: {
	workspaceId: number;
	projectId: number;
	/** The project's ended sprints; a new one loads the trends again. */
	endedIds: string;
	estimatesOn: boolean;
	renderHistory?: (sprints: TrendSprint[], time: boolean) => ReactNode;
}) {
	const { figures, failed, retry } = useSprintFigures(
		() => api.getSprintTrends(workspaceId, projectId),
		[workspaceId, projectId, endedIds, estimatesOn],
	);
	const time = estimatesOn && !!figures?.timeEstimatesOn;
	return (
		<>
			<TrendSummary
				figures={figures}
				failed={failed}
				retry={retry}
				time={time}
				reportView={!!renderHistory}
			/>
			{renderHistory?.(figures?.sprints ?? [], time)}
		</>
	);
}
function TrendSummary({
	figures,
	failed,
	retry,
	time,
	reportView,
}: {
	figures: SprintTrends | null;
	failed: boolean;
	retry: () => void;
	time: boolean;
	reportView: boolean;
}) {
	const headingId = useId();
	const [unit, setUnit] = useState<"tasks" | "time">("tasks");
	if (failed) {
		return (
			<div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
				<p className="text-error-700">Couldn't load the sprint trends.</p>
				<button
					type="button"
					aria-label="Try again to load the trends"
					onClick={retry}
					className={`${buttonSecondaryClass} any-pointer-coarse:min-h-11`}
				>
					Try again
				</button>
			</div>
		);
	}
	if (!figures) return <p className="text-muted text-sm">Loading trends…</p>;
	if (!figures.sprints.length || (reportView && figures.sprints.length === 1))
		return null;
	const hasTime = figures.sprints.some(({ effort }) => effort?.minutes != null);

	const early = figures.sprints.some((s) => s.endedEarly);
	const showTimeChart = time && hasTime;
	return (
		<section
			aria-labelledby={headingId}
			className={
				reportView
					? "flex min-w-0 flex-col gap-4 [&_figcaption]:text-sm [&_ul]:text-sm"
					: "flex flex-col gap-3 rounded-lg border border-line bg-surface px-3 py-3 shadow-sm md:px-4"
			}
		>
			<h3
				id={headingId}
				className={reportView ? "sr-only" : "font-bold text-content text-sm"}
			>
				Sprint trends
			</h3>
			<Averages reportView={reportView} average={figures.average} time={time} />
			{(!reportView || (early && figures.average.tasks !== null)) && (
				<p className={reportView ? "text-muted text-sm" : "text-muted text-xs"}>
					Sprints ended early are marked and left out of the averages.
				</p>
			)}
			{reportView && (
				<div className="flex items-center gap-2">
					{showTimeChart && (
						<SegmentedToggle
							label="Chart unit"
							value={unit}
							onChange={setUnit}
							options={[
								{ value: "tasks", text: "Tasks" },
								{ value: "time", text: "Hours" },
							]}
						/>
					)}
					<InfoTip label="How to read the chart">
						<TrendLegend />
					</InfoTip>
				</div>
			)}
			<Suspense fallback={<div className="h-48" />}>
				<div
					className={
						reportView
							? "grid grid-cols-1 gap-4"
							: "grid grid-cols-1 gap-4 lg:grid-cols-2"
					}
				>
					{reportView ? (
						<Chart
							data={figures}
							unit={showTimeChart ? unit : "tasks"}
							compact
						/>
					) : (
						<>
							<Chart data={figures} unit="tasks" />
							{showTimeChart && <Chart data={figures} unit="time" />}
						</>
					)}
				</div>
			</Suspense>
			{!reportView && <Table data={figures} time={time} />}
		</section>
	);
}
