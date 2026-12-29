import { useState } from "react";
import type { MetricsHistoryBucket } from "../../types";
import { ColumnBars } from "./ColumnBars";
import { SegmentedToggle } from "./SegmentedToggle";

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
			className="flex min-w-0 flex-1 flex-col"
			aria-label="Completion trend"
		>
			<div className="flex min-h-10 flex-wrap items-center justify-between gap-2">
				<h2>Completion trend</h2>
				{weeks.length > 4 && (
					<SegmentedToggle
						label="Chart period"
						value={period}
						onChange={setPeriod}
						options={[
							{ value: 4, text: "4 weeks" },
							{ value: 8, text: "8 weeks" },
						]}
					/>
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
					<ColumnBars
						label="Tasks completed by week starting date"
						columns={visible.map(({ weekStart, throughput }) => ({
							key: weekStart,
							value: throughput,
							foot: (
								<time dateTime={weekStart}>
									<span className="sr-only">
										{" "}
										tasks completed for week starting{" "}
									</span>
									{weekLabel.format(new Date(weekStart))}
								</time>
							),
						}))}
					/>
				</>
			)}
		</section>
	);
}
