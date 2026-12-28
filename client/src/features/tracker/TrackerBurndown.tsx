// #413: the burndown of one sprint, closed until asked for.
import { ChevronRight } from "lucide-react";
import { lazy, type ReactNode, Suspense, useId, useState } from "react";
import { api } from "../../api";
import { buttonSecondaryClass } from "../../shared/atomClasses";
import { dayLabel, figure, signedFigure } from "./burndownModel";
import { DailyWorkloadChanges } from "./DailyWorkloadChanges";
import type { BurndownDay, SprintBurndown } from "./trackerSprintApi";
import { useSprintFigures } from "./useSprintReport";

const Chart = lazy(() => import("./TrackerBurndownChart"));

type Props = {
	earlyLabelShown?: boolean;
	workspaceId: number;
	sprintId: number;
	sprintName: string;
	ended: boolean;
	reportView?: boolean;
	/** Report view only: places the chart and the daily changes apart. */
	slots?: (parts: { chart: ReactNode; changes: ReactNode }) => ReactNode;
	/** What a running sprint's figures depend on; a change loads them again. */
	signals: readonly unknown[];
};

const amount = (value: number, unit: SprintBurndown["unit"]) =>
	unit === "time"
		? figure(value, unit)
		: `${value} ${value === 1 ? "task" : "tasks"}`;

/** Unknown time is said beside a figure, so it never reads as no work. */
const unknown = (count: number | null) =>
	count
		? ` (${count} open ${count === 1 ? "task" : "tasks"} not fully estimated)`
		: "";

function Summary({ data, ended }: { data: SprintBurndown; ended: boolean }) {
	const { unit, start, days } = data;
	const last = days[days.length - 1];
	if (!last) return null;
	const time = unit === "time";
	const first = time ? (start.minutes ?? 0) : start.remaining;
	const now = (time && last.minutes) || last.tasks;
	return (
		<p className="text-content text-sm tabular-nums">
			{`${amount(first, unit)} remaining at the start${time ? unknown(start.unestimated) : ""}, ${amount(now.remaining, unit)} ${ended ? "at the end" : "today"}${time ? unknown(last.unestimated) : ""}.`}
		</p>
	);
}

const COLUMNS = [
	["completed", "Completed"],
	["added", "Added"],
	["reopened", "Reopened"],
	["removed", "Removed"],
	["canceled", "Canceled"],
] as const;

function Table({
	data,
	sprintName,
}: {
	data: SprintBurndown;

	sprintName: string;
}) {
	const { unit, start, days } = data;
	const time = unit === "time";
	const cell = "py-1 pr-3 text-right";
	const moved = (day: BurndownDay) => (time && day.minutes) || day.tasks;
	return (
		<details className="text-sm">
			<summary className="w-fit cursor-pointer rounded-sm font-medium text-label focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 any-pointer-coarse:min-h-11">
				Show daily figures<span className="sr-only"> of {sprintName}</span>
			</summary>
			<div className="mt-2 overflow-x-auto">
				<table className="w-full text-xs tabular-nums">
					<caption className="sr-only">{sprintName}: figures by day</caption>
					<thead>
						<tr className="text-muted">
							<th scope="col" className="py-1 pr-3 text-left font-medium">
								Day
							</th>
							{COLUMNS.map(([key, label]) => (
								<th key={key} scope="col" className={`${cell} font-medium`}>
									{label}
								</th>
							))}
							{time && (
								<th scope="col" className={`${cell} font-medium`}>
									Re-estimated
								</th>
							)}
							<th scope="col" className={`${cell} font-medium`}>
								Remaining
							</th>
							{time && (
								<th scope="col" className={`${cell} font-medium`}>
									Not estimated
								</th>
							)}
						</tr>
					</thead>
					<tbody className="text-content">
						<tr className="border-line border-t">
							<th scope="row" className="py-1 pr-3 text-left font-normal">
								At start
							</th>
							{COLUMNS.map(([key]) => (
								<td key={key} className={cell} />
							))}
							{time && <td className={cell} />}
							<td className={cell}>
								{figure(time ? (start.minutes ?? 0) : start.remaining, unit)}
							</td>
							{time && <td className={cell}>{start.unestimated}</td>}
						</tr>
						{days.map((day) => (
							<tr key={day.date} className="border-line border-t">
								<th
									scope="row"
									className="whitespace-nowrap py-1 pr-3 text-left font-normal"
								>
									{dayLabel(day.date)}
								</th>
								{COLUMNS.map(([key]) => (
									<td key={key} className={cell}>
										{figure(moved(day)[key], unit)}
									</td>
								))}
								{time && (
									<td className={cell}>
										{signedFigure(moved(day).reestimated, unit)}
									</td>
								)}
								<td className={cell}>{figure(moved(day).remaining, unit)}</td>
								{time && <td className={cell}>{day.unestimated}</td>}
							</tr>
						))}
					</tbody>
				</table>
			</div>
		</details>
	);
}

export function BurndownBody({
	earlyLabelShown,
	workspaceId,
	sprintId,
	sprintName,
	ended,
	signals,
	reportView,
	slots,
}: Props) {
	const { figures, failed, retry } = useSprintFigures(
		() => api.getSprintBurndown(workspaceId, sprintId),
		[workspaceId, sprintId, ...signals],
	);
	if (failed) {
		const alert = (
			<div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
				<p className="text-error-700">Couldn't load the burndown.</p>
				<button
					type="button"
					aria-label={`Try again to load the burndown of ${sprintName}`}
					onClick={retry}
					className={`${buttonSecondaryClass} any-pointer-coarse:min-h-11`}
				>
					Try again
				</button>
			</div>
		);
		return slots ? slots({ chart: alert, changes: null }) : alert;
	}
	if (!figures) {
		const loading = <p className="text-muted text-sm">Loading…</p>;
		return slots ? slots({ chart: loading, changes: null }) : loading;
	}
	if (reportView && slots) {
		return slots({
			chart: (
				<div className="flex min-w-0 flex-1 flex-col gap-3">
					{!earlyLabelShown && figures.endedEarly && (
						<p className="font-semibold text-content text-sm">
							Ended early, planned to end {dayLabel(figures.plannedEndDate)}
						</p>
					)}
					{!figures.zoneRecorded && (
						<p className="text-muted text-xs">
							Days are shown in UTC: this sprint ended before its time zone was
							recorded.
						</p>
					)}
					{figures.days.length >= 2 && (
						<h2 className="flex min-h-10 items-center gap-2">
							Remaining work
							{figures.unit === "time" && (
								<span className="text-sm font-normal text-label">Hours</span>
							)}
						</h2>
					)}
					<Suspense fallback={<div className="h-44 flex-1" />}>
						<Chart reportView data={figures} sprintName={sprintName} />
					</Suspense>
				</div>
			),
			changes: <DailyWorkloadChanges data={figures} />,
		});
	}
	return (
		<div className={reportView ? "flex flex-col gap-2" : "flex flex-col gap-2"}>
			{!earlyLabelShown && figures.endedEarly && (
				<p className="font-semibold text-content text-sm">
					Ended early, planned to end {dayLabel(figures.plannedEndDate)}
				</p>
			)}
			{!reportView && <Summary data={figures} ended={ended} />}
			{!reportView && ended && figures.unit === "tasks" && (
				<p className="text-muted text-xs">
					No estimates were recorded for this sprint.
				</p>
			)}
			{!figures.zoneRecorded && (
				<p className="text-muted text-xs">
					Days are shown in UTC: this sprint ended before its time zone was
					recorded.
				</p>
			)}
			<div className={reportView ? "flex flex-col gap-6" : "contents"}>
				{(!reportView || figures.days.length >= 2) && (
					<div
						className={reportView ? "flex min-w-0 flex-col gap-4" : "contents"}
					>
						{reportView && figures.days.length >= 2 && (
							<h4 className="text-sm font-semibold text-strong">
								Remaining work{" "}
								<span className="ml-2 text-xs font-normal text-label">
									{figures.unit === "time" ? "Hours" : "Tasks"}
								</span>
							</h4>
						)}
						<Suspense
							fallback={<div className={reportView ? "h-40" : "h-56"} />}
						>
							<Chart
								reportView={reportView}
								data={figures}
								sprintName={sprintName}
							/>
						</Suspense>
					</div>
				)}
				{reportView ? (
					<DailyWorkloadChanges data={figures} />
				) : (
					<Table data={figures} sprintName={sprintName} />
				)}
			</div>
		</div>
	);
}

export function TrackerBurndown(props: Props) {
	const bodyId = useId();
	const [open, setOpen] = useState(false);
	if (props.reportView)
		return (
			<>
				<BurndownBody {...props} />
			</>
		);
	return (
		<div className="flex flex-col gap-2">
			<button
				type="button"
				aria-label={`Burndown of ${props.sprintName}`}
				aria-expanded={open}
				aria-controls={open ? bodyId : undefined}
				onClick={() => setOpen(!open)}
				className="flex w-fit cursor-pointer items-center gap-1.5 rounded-sm font-medium text-label text-sm focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 any-pointer-coarse:min-h-11"
			>
				<ChevronRight
					size={14}
					aria-hidden
					className={`shrink-0 text-muted transition-transform duration-150 motion-reduce:transition-none ${open ? "rotate-90" : ""}`}
				/>
				Burndown
			</button>
			{open && (
				<div id={bodyId}>
					<BurndownBody {...props} />
				</div>
			)}
		</div>
	);
}
