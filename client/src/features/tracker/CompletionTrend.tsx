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
		<section
			className="min-w-0 rounded-lg border border-line p-5"
			aria-label="Completion trend"
		>
			<div className="flex flex-wrap items-center justify-between gap-2">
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
								className="cursor-pointer rounded-sm px-3 py-1 text-sm font-medium text-label hover:text-strong aria-pressed:bg-surface aria-pressed:text-primary-700 aria-pressed:shadow-sm motion-safe:active:scale-[.97]"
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
					<p className="mt-2 text-neutral-700">
						{total} {total === 1 ? "task" : "tasks"} completed in{" "}
						{visible.length} {visible.length === 1 ? "week" : "weeks"}
					</p>
					<ol
						aria-label="Tasks completed by week starting date"
						className="mt-4 grid gap-2"
					>
						{visible.map(({ weekStart, throughput }) => {
							const date = weekLabel.format(new Date(weekStart));
							return (
								<li
									key={weekStart}
									className="grid grid-cols-[4rem_minmax(0,1fr)_2.5rem] items-center gap-3 tabular-nums"
								>
									<span className="col-start-3 row-start-1 text-right font-semibold">
										{throughput}
									</span>
									<time
										className="col-start-1 row-start-1 text-label"
										dateTime={weekStart}
									>
										<span className="sr-only">
											{" "}
											tasks completed for week starting{" "}
										</span>
										{date}
									</time>
									<div className="col-start-2 row-start-1 h-3 rounded-sm bg-subtle">
										<div
											aria-hidden
											className="h-full rounded-sm bg-[var(--chart-throughput)]"
											style={{ width: `${(throughput / peak) * 100}%` }}
										/>
									</div>
								</li>
							);
						})}
					</ol>
				</>
			)}
		</section>
	);
}
