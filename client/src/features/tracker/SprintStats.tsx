import { type ReactNode, useId } from "react";
import { SPRINT_HEALTH } from "./TrackerSprintHealth";
import type { SprintReport } from "./trackerSprintApi";

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

/** What the health state rests on, in words; nothing without a gap. */
function evidence(gap: number | null): string | null {
	if (gap === null) return null;
	if (gap === 0) return "Done matches time elapsed.";
	const points = count(Math.abs(gap), "percentage point");
	return `Done is ${points} ${gap < 0 ? "ahead of" : "behind"} time elapsed.`;
}

/** Decorative: the figure and the label beside it carry the meaning. */
function StatBar({ value, fill }: { value: number; fill: string }) {
	return (
		<div
			className="mt-2 h-2 overflow-hidden rounded-full bg-neutral-200"
			aria-hidden
		>
			<div
				className={`h-full rounded-full ${fill}`}
				style={{ width: `${value}%` }}
			/>
		</div>
	);
}

function Stat({
	label,
	figure,
	caption,
	note,
	bar,
}: {
	label: string;
	figure: string;
	caption?: string;
	note?: string;
	bar?: ReactNode;
}) {
	return (
		<div className="min-w-0">
			<dt className="text-sm font-medium text-label">{label}</dt>
			<dd className="mt-1 text-[31px] font-extrabold leading-9 tracking-tight tabular-nums text-strong">
				{figure}
			</dd>
			{/* Every stat keeps the bar's row, so the captions line up. */}
			{bar ?? <div className="mt-2 h-2" aria-hidden />}
			{caption && (
				<dd className="mt-1.5 text-sm text-label tabular-nums">{caption}</dd>
			)}
			{note && <dd className="text-sm text-label tabular-nums">{note}</dd>}
		</div>
	);
}

/**
 * The running sprint in Reports: its verdict and the four figures it rests on,
 * on one grid. `children` sit beneath the figures (the effort line).
 */
export function SprintStats({
	name,
	dates,
	report,
	children,
}: {
	name: string;
	dates?: string | null;
	report: SprintReport;
	children?: ReactNode;
}) {
	const headingId = useId();
	const { health, progress, commitment, days } = report;
	const { label, tone } = SPRINT_HEALTH[health.state];
	const timeLeft =
		days.overdueBy > 0
			? `Overdue by ${count(days.overdueBy, "day")}`
			: `${count(days.remaining, "day")} left`;
	const changes = [
		commitment.added && `${commitment.added} added`,
		commitment.removed && `${commitment.removed} removed`,
		commitment.canceled && `${commitment.canceled} canceled`,
	]
		.filter(Boolean)
		.join(", ");
	const sentence = evidence(health.gap);
	return (
		<section aria-labelledby={headingId} className="grid min-w-0 gap-5">
			<div className="grid gap-1">
				<div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
					<h2 id={headingId} className="min-w-0 wrap-anywhere">
						{name}
					</h2>
					<div className="flex flex-wrap items-center gap-3 text-sm">
						<span className={`rounded-sm px-2 py-1 font-semibold ${tone}`}>
							<span className="sr-only">Sprint health: </span>
							{label}
						</span>
						<strong className="font-medium text-strong">{timeLeft}</strong>
					</div>
				</div>
				{dates && <p className="text-sm text-label">{dates}</p>}
				{sentence && <p className="text-sm text-label">{sentence}</p>}
				{health.overloaded.length > 0 && (
					<p className="text-sm text-label wrap-anywhere">
						Overloaded: {health.overloaded.join(", ")}
					</p>
				)}
			</div>
			<dl className="grid grid-cols-2 gap-x-8 gap-y-5 md:grid-cols-4">
				<Stat
					label="Time elapsed"
					figure={`${health.timePercent}%`}
					caption={`${days.elapsed} of ${count(days.total, "day")}`}
					bar={<StatBar value={health.timePercent} fill="bg-ink" />}
				/>
				{progress.percent !== null && (
					<>
						<Stat
							label="Tasks done"
							figure={`${progress.percent}%`}
							caption={`${progress.completed} of ${count(progress.eligible, "task")}`}
							bar={<StatBar value={progress.percent} fill="bg-success-500" />}
						/>
						<Stat
							label="Remaining"
							figure={String(health.openTasks)}
							caption={health.openTasks === 1 ? "task" : "tasks"}
						/>
						<Stat
							label="Scope"
							figure={String(progress.eligible)}
							caption={`${commitment.committed} at the start`}
							note={changes}
						/>
					</>
				)}
			</dl>
			{progress.percent === null && (
				<p className="text-sm text-label">No tasks to measure yet.</p>
			)}
			{children}
		</section>
	);
}
