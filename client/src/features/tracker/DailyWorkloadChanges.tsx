import {
	CircleCheck,
	CircleMinus,
	CirclePlus,
	CircleX,
	Clock,
	RotateCcw,
} from "lucide-react";
import { dayLabel, figure } from "./burndownModel";
import type { SprintBurndown } from "./trackerSprintApi";

const changes = [
	["added", 1, CirclePlus],
	["reopened", 1, RotateCcw],
	["completed", -1, CircleCheck],
	["removed", -1, CircleMinus],
	["canceled", -1, CircleX],
	["reestimated", 1, Clock],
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
		<section className="mt-3 min-w-0 text-sm tabular-nums">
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
							className="relative pl-5 py-1.5 before:absolute before:left-1 before:inset-y-0 before:w-px before:bg-line first:before:top-4 last:before:h-4 only:before:hidden"
						>
							<span
								aria-hidden
								className={`absolute left-0 top-3 size-[9px] rounded-full ring-2 ring-surface ${active ? "bg-link" : "bg-surface border border-muted"}`}
							/>
							<div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
								<span
									className={`text-[13px] font-medium ${delta > 0 ? "text-cat-peach-700" : active ? "text-content" : "text-label"}`}
								>
									{delta
										? `${sign(delta)}${amount(Math.abs(delta))} net`
										: active
											? "No net change"
											: "No changes"}
								</span>
								<time dateTime={day.date} className="text-[12px] text-muted">
									{dayLabel(day.date)}
								</time>
								{!active && (
									<span className="text-[13px] text-label">
										{amount(current.remaining)} remaining
										{missing(day.unestimated)}
									</span>
								)}
							</div>
							{active && (
								<div className="mt-0.5 flex flex-wrap items-center gap-x-4 gap-y-1">
									{events.map(([key, direction, Icon]) => {
										const value = current[key] * direction;
										const count = day.tasks[key];
										return (
											<span
												key={key}
												className={`inline-flex items-center gap-1 text-[13px] ${key === "completed" ? "text-cat-mint-700" : (value || direction) > 0 ? "text-cat-peach-700" : "text-label"}`}
											>
												<Icon aria-hidden size={14} />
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
									<span>
										<strong className="font-semibold text-strong">
											{amount(current.remaining)} remaining
										</strong>
										<span className="text-[12px] text-label">
											{missing(day.unestimated)}
										</span>
									</span>
								</div>
							)}
						</li>
					);
				})}
			</ol>
		</section>
	);
}
