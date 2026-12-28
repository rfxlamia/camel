import { ArcGauge } from "./ArcGauge";
import { figure } from "./burndownModel";
import type { SprintBurndown } from "./trackerSprintApi";

const tasks = (n: number) => `${n} ${n === 1 ? "task" : "tasks"}`;

type Kind = "added" | "completed" | "removed";
const KINDS: { key: Kind; label: string; color: string }[] = [
	{ key: "added", label: "Added", color: "var(--chart-throughput)" },
	{ key: "completed", label: "Completed", color: "var(--chart-wip)" },
	{ key: "removed", label: "Removed", color: "var(--chart-lead-time)" },
];

/** What the whole sprint added, finished and took out, in tasks or in time. */
function totals(data: SprintBurndown) {
	const sum = (pick: "minutes" | "tasks") => {
		const out = { added: 0, completed: 0, removed: 0 };
		const counts = {
			added: 0,
			reopened: 0,
			completed: 0,
			removed: 0,
			canceled: 0,
		};
		for (const day of data.days) {
			const m = (pick === "minutes" ? day.minutes : day.tasks) ?? day.tasks;
			out.added += m.added + m.reopened + Math.max(0, m.reestimated);
			out.completed += m.completed;
			out.removed += m.removed + m.canceled + Math.max(0, -m.reestimated);
			counts.added += day.tasks.added;
			counts.reopened += day.tasks.reopened;
			counts.completed += day.tasks.completed;
			counts.removed += day.tasks.removed;
			counts.canceled += day.tasks.canceled;
		}
		return { out, counts };
	};
	const time = data.unit === "time" ? sum("minutes") : null;
	// A sprint measured in time still counts tasks when no minutes moved.
	const timed = !!time && Object.values(time.out).some((n) => n > 0);
	const { out, counts } = timed && time ? time : sum("tasks");
	const first = timed ? (data.start.minutes ?? 0) : data.start.remaining;
	const last = data.days.at(-1);
	const left = last
		? timed
			? (last.minutes ?? last.tasks).remaining
			: last.tasks.remaining
		: first;
	return { out, counts, timed, net: left - first };
}

const show = (n: number, timed: boolean) =>
	timed ? figure(n, "time") : String(n);

export function DailyWorkloadChanges({ data }: { data: SprintBurndown }) {
	const { out, counts, timed, net } = totals(data);
	const unestimated = data.days.at(-1)?.unestimated ?? data.start.unestimated;
	const total = out.added + out.completed + out.removed;
	const breakdown: Record<Kind, string> = {
		added: `${tasks(counts.added)} added, ${tasks(counts.reopened)} reopened`,
		completed: `${tasks(counts.completed)} completed`,
		removed: `${tasks(counts.removed)} removed, ${tasks(counts.canceled)} canceled`,
	};
	const netText = `${net > 0 ? "+" : net < 0 ? "−" : ""}${show(Math.abs(net), timed)}`;
	return (
		<section
			aria-label="Daily workload changes"
			className="flex min-w-0 flex-1 flex-col"
		>
			<h2 className="text-[1.125rem] font-semibold tracking-tight text-strong">
				Daily workload changes
			</h2>
			{total === 0 ? (
				<p className="mt-6 text-label">No changes in this sprint yet.</p>
			) : (
				<div className="mt-4 flex flex-1 flex-col justify-between gap-6">
					<div className="flex flex-wrap items-center justify-center gap-x-10 gap-y-4">
						<div
							role="img"
							aria-label={`Net change ${netText} over ${data.days.length} ${data.days.length === 1 ? "day" : "days"}`}
							className="relative size-64 shrink-0"
						>
							<ArcGauge
								width={20}
								arcs={KINDS.map(({ key, color }) => ({
									key,
									color,
									value: out[key],
								}))}
							/>
							<div className="absolute inset-0 grid place-content-center pb-4 text-center tabular-nums">
								<strong className="text-[2.125rem] font-semibold leading-10 text-strong">
									{netText}
								</strong>
								<span className="text-label">Net change</span>
							</div>
						</div>
						<ul className="grid gap-3">
							{KINDS.map(({ key, label, color }) => (
								<li
									key={key}
									title={breakdown[key]}
									className="flex items-center gap-3 text-content"
								>
									<span
										aria-hidden
										className="size-3.5 rounded-full"
										style={{ background: color }}
									/>
									{label}
									<span className="sr-only">
										: {show(out[key], timed)}, {breakdown[key]}
									</span>
								</li>
							))}
						</ul>
					</div>
					{timed && unestimated ? (
						<p className="text-center text-sm text-label">
							{tasks(unestimated)} not fully estimated
						</p>
					) : null}
					<ul className="grid grid-cols-3 gap-2 rounded-lg bg-subtle p-4">
						{KINDS.map(({ key, label, color }) => (
							<li
								key={key}
								title={breakdown[key]}
								className="flex flex-col items-center gap-1 tabular-nums"
							>
								<div className="relative size-20">
									<ArcGauge
										width={24}
										arcs={[
											{ key, color, value: out[key] },
											{
												key: "rest",
												color: "transparent",
												value: total - out[key],
											},
										]}
									/>
									<strong className="absolute inset-0 grid place-content-center pb-1 text-lg font-semibold text-strong">
										{show(out[key], timed)}
									</strong>
								</div>
								<span className="text-label">{label}</span>
							</li>
						))}
					</ul>
				</div>
			)}
		</section>
	);
}
