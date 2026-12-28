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
			<div className="flex flex-wrap items-center justify-between gap-2">
				<h2>Completion trend</h2>
				{weeks.length > 4 && (
					<div role="group" aria-label="Chart period" className="flex gap-2">
						{[4, 8].map((n) => (
							<button
								key={n}
								type="button"
								aria-pressed={period === n}
								onClick={() => setPeriod(n)}
								className="cursor-pointer border-b-2 border-transparent px-1 py-1.5 text-sm text-neutral-700 hover:text-content focus-visible:outline-focus aria-pressed:border-primary-500 aria-pressed:font-semibold aria-pressed:text-primary-700"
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
						className="mt-4 flex"
					>
						{visible.map(({ weekStart, throughput }) => {
							const date = weekLabel.format(new Date(weekStart));
							return (
								<li
									key={weekStart}
									className="min-w-0 flex-1 text-center tabular-nums"
									title={`Week starting ${date} · ${throughput} ${throughput === 1 ? "task" : "tasks"} completed`}
								>
									<div className="flex h-32 flex-col items-center justify-end border-b border-line">
										<span className="mb-1 text-sm font-medium">
											{throughput}
										</span>
										<div
											aria-hidden
											className="w-3/5 max-w-12 rounded-t-sm bg-[var(--chart-throughput)]"
											style={{ height: `${(throughput / peak) * 76}%` }}
										/>
									</div>
									<time
										className="mt-2 block text-sm text-neutral-700"
										dateTime={weekStart}
									>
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
