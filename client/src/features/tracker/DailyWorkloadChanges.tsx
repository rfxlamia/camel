import {
	ArrowRight,
	CircleCheck,
	CircleMinus,
	CirclePlus,
	CircleX,
	Clock,
	RotateCcw,
} from "lucide-react";
import { dayLabel, figure, signedFigure } from "./burndownModel";
import type { SprintBurndown } from "./trackerSprintApi";

const changes = [
	["added", "Added", 1, CirclePlus],
	["completed", "Completed", -1, CircleCheck],
	["reopened", "Reopened", 1, RotateCcw],
	["removed", "Removed", -1, CircleMinus],
	["canceled", "Canceled", -1, CircleX],
	["reestimated", "Re-estimated", 1, Clock],
] as const;

export function DailyWorkloadChanges({ data }: { data: SprintBurndown }) {
	const { days, start, unit } = data;
	const time = unit === "time";
	const peak = days.reduce(
		(max, day) =>
			Math.max(
				max,
				...changes.map(([key]) => Math.abs((day.minutes ?? day.tasks)[key])),
			),
		1,
	);
	const amount = (n: number) =>
		time ? figure(n, unit) : `${n} ${n === 1 ? "task" : "tasks"}`;
	return (
		<section className="mt-3 min-w-0">
			<h4 className="font-semibold text-[16px]">Daily workload changes</h4>
			<ol className="divide-y divide-line tabular-nums">
				{days.map((day, i) => {
					const prev = days[i - 1];
					const before = time
						? (prev?.minutes?.remaining ?? start.minutes ?? 0)
						: (prev?.tasks.remaining ?? start.remaining);
					const current = day.minutes ?? day.tasks;
					const delta = current.remaining - before;
					const events = changes.filter(
						([key]) => current[key] || day.tasks[key],
					);
					const missingBefore = prev?.unestimated ?? start.unestimated ?? 0;
					const missing = day.unestimated ?? 0;
					const active =
						events.length > 0 || missingBefore !== missing || delta !== 0;
					return (
						<li
							key={day.date}
							className="grid items-center gap-4 py-4 @min-[52rem]/project:grid-cols-[minmax(18rem,2fr)_minmax(0,3fr)] @min-[52rem]/project:gap-12"
						>
							<div>
								<div className="flex flex-wrap items-center gap-4 text-sm">
									<time dateTime={day.date} className="font-medium text-label">
										{dayLabel(day.date)}
									</time>
									<span
										className={
											delta > 0
												? "font-semibold text-cat-peach-700"
												: delta < 0
													? "font-semibold text-cat-mint-700"
													: "text-muted"
										}
									>
										{delta
											? `${delta > 0 ? "+" : "−"}${amount(Math.abs(delta))}`
											: active
												? "No net change"
												: "No changes"}
									</span>
								</div>
								<div className="mt-1 flex flex-wrap items-center gap-2">
									{delta !== 0 && (
										<>
											<span className="text-label">
												{time ? amount(before) : before}
											</span>
											<ArrowRight
												aria-hidden
												size={16}
												className="text-muted"
											/>
											<span className="sr-only">to</span>
										</>
									)}
									<strong className="font-semibold text-[18px]">
										{amount(current.remaining)} remaining
									</strong>
								</div>
								{time && (missingBefore > 0 || missing > 0) && (
									<p className="mt-1 text-sm text-label">
										{missingBefore !== missing && `${missingBefore} → `}
										{missing} {missing === 1 ? "task" : "tasks"} not fully
										estimated
									</p>
								)}
							</div>
							{events.length > 0 && (
								<ul className="space-y-2">
									{events.map(([key, label, sign, Icon]) => {
										const change = current[key] * sign;
										return (
											<li
												key={key}
												className="grid grid-cols-[9rem_1fr_5rem] items-center gap-2 text-sm"
											>
												<span className="flex items-center gap-2">
													<Icon
														aria-hidden
														size={16}
														className={
															(change || sign) > 0
																? "text-cat-peach-700"
																: "text-cat-mint-700"
														}
													/>
													{label}
												</span>
												<span
													aria-hidden
													className="h-2 rounded-full bg-subtle"
												>
													<span
														className={`block h-full rounded-full ${change > 0 ? "bg-cat-peach-500" : "bg-success-500"}`}
														style={{
															width: `${(Math.abs(change) * 100) / peak}%`,
														}}
													/>
												</span>
												<strong className="text-right font-medium">
													{time && !change
														? amountTask(day.tasks[key] * sign)
														: signedFigure(change, unit)}
												</strong>
											</li>
										);
									})}
								</ul>
							)}
						</li>
					);
				})}
			</ol>
		</section>
	);
}
function amountTask(n: number) {
	return `${signedFigure(n, "tasks")} ${Math.abs(n) === 1 ? "task" : "tasks"}`;
}
