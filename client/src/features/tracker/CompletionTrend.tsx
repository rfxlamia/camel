import { useState } from "react";
import type { MetricsHistoryBucket } from "../../types";

const weekLabel = new Intl.DateTimeFormat("en-US", {
	month: "short",
	day: "numeric",
});

export function CompletionTrend({ weeks }: { weeks: MetricsHistoryBucket[] }) {
	const [period, setPeriod] = useState(4);
	const visible = weeks.slice(-period);
	const peak = Math.max(0, ...visible.map((week) => week.throughput));
	const total = visible.reduce((sum, week) => sum + week.throughput, 0);
	return (
		<section className="min-w-0" aria-label="Completion trend">
			<div className="flex min-h-10 flex-wrap items-center justify-between gap-2">
				<h2>Completion trend</h2>
				{weeks.length > 4 && (
					<div
						role="group"
						aria-label="Chart period"
						className="flex rounded-md bg-subtle p-1"
					>
						{[4, 8].map((n) => (
							<button
								key={n}
								type="button"
								aria-pressed={period === n}
								onClick={() => setPeriod(n)}
								className="cursor-pointer rounded-sm px-3 py-1 text-sm font-medium text-label hover:text-strong aria-pressed:bg-surface aria-pressed:text-primary-700 motion-safe:active:scale-[.97]"
							>
								{n} weeks
							</button>
						))}
					</div>
				)}
			</div>
			{!visible.length ? (
				<p className="mt-3 text-neutral-700">
					No completion history available.
				</p>
			) : !peak ? (
				<p className="mt-3 text-neutral-700">
					No tasks completed in the last{" "}
					{visible.length === 1 ? "week" : `${visible.length} weeks`}.
				</p>
			) : (
				<>
					<p className="mt-1 text-sm text-label">
						{total} {total === 1 ? "task" : "tasks"} completed in{" "}
						{visible.length} {visible.length === 1 ? "week" : "weeks"}
					</p>
					<ol
						aria-label="Tasks completed by week starting date"
						className="mt-4 flex gap-3"
					>
						{visible.map(({ weekStart, throughput }) => {
							const date = weekLabel.format(new Date(weekStart));
							return (
								<li
									key={weekStart}
									className="flex min-w-0 flex-1 flex-col items-center gap-1.5 tabular-nums"
								>
									<span className="font-semibold">{throughput}</span>
									<div className="flex h-36 w-full items-end rounded-md bg-subtle">
										<div
											aria-hidden
											className="w-full rounded-md bg-[var(--chart-throughput)]"
											style={{
												height: throughput
													? `${Math.max(4, (throughput / peak) * 144)}px`
													: 0,
											}}
										/>
									</div>
									<time className="text-sm text-label" dateTime={weekStart}>
										<span className="sr-only">
											{" "}
											tasks completed for week starting{" "}
										</span>
										{date}
									</time>
								</li>
							);
						})}
					</ol>
				</>
			)}
		</section>
	);
}
