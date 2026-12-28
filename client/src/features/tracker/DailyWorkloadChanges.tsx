import { dayLabel, figure } from "./burndownModel";
import type { SprintBurndown } from "./trackerSprintApi";

const changes = [
	["added", 1],
	["reopened", 1],
	["completed", -1],
	["removed", -1],
	["canceled", -1],
	["reestimated", 1],
] as const;
const tasks = (n: number) => `${n} ${n === 1 ? "task" : "tasks"}`;
const sign = (n: number) => (n > 0 ? "+" : "−");
const missing = (n: number | null) =>
	n ? ` (${tasks(n)} not fully estimated)` : "";

export function DailyWorkloadChanges({ data }: { data: SprintBurndown }) {
	const { days, start, unit } = data;
	const time = unit === "time";
	const amount = (n: number) => (time ? figure(n, unit) : tasks(n));
	return (
		<section className="min-w-0 grow basis-[38rem] text-sm tabular-nums">
			<h4 className="font-semibold text-strong">Daily workload changes</h4>
			<p className="mt-0.5 text-[12px] text-label">
				{amount(time ? (start.minutes ?? 0) : start.remaining)} at sprint start
				{missing(start.unestimated)}
			</p>
			<ol aria-label="Daily workload changes" className="mt-2">
				{days.map((day, i) => {
					const prev = days[i - 1];
					const before = time
						? (prev?.minutes?.remaining ?? start.minutes ?? 0)
						: (prev?.tasks.remaining ?? start.remaining);
					const current = day.minutes ?? day.tasks;
					// The log may include both reopening and removing the same task.
					const delta = current.remaining - before;
					const events = changes.filter(
						([key]) => current[key] || day.tasks[key],
					);
					const active =
						events.length > 0 ||
						(prev?.unestimated ?? start.unestimated) !== day.unestimated ||
						delta !== 0;
					return (
						<li
							key={day.date}
							className="grid grid-cols-[4rem_minmax(0,1fr)_auto] items-baseline gap-x-4 border-b border-line py-2.5 last:border-0"
						>
							<time dateTime={day.date} className="text-xs text-label">
								{dayLabel(day.date)}
							</time>
							<div>
								<span
									className={`text-[13px] ${delta > 0 ? "text-cat-peach-700" : active ? "text-content" : "text-label"}`}
								>
									{delta
										? `${sign(delta)}${amount(Math.abs(delta))} net`
										: active
											? "No net change"
											: "No changes"}
								</span>
								{events.length > 0 && (
									<div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-1 text-[13px] font-[400] text-label">
										{events.map(([key, direction]) => {
											const value = current[key] * direction;
											const count = day.tasks[key];
											return (
												<span key={key}>
													{" "}
													{sign(value || direction)}
													{value ? figure(Math.abs(value), unit) : tasks(count)}{" "}
													{key === "reestimated" ? "re-estimated" : key}
													{time &&
														value !== 0 &&
														count > 0 &&
														` (${tasks(count)})`}
												</span>
											);
										})}
									</div>
								)}
							</div>
							<div className="text-right">
								<strong className="text-base font-medium text-content">
									{amount(current.remaining)} remaining
								</strong>
								{day.unestimated ? (
									<span className="block text-xs text-label">
										{missing(day.unestimated)}
									</span>
								) : null}
							</div>
						</li>
					);
				})}
			</ol>
		</section>
	);
}
