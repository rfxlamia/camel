import { dayLabel, figure } from "./burndownModel";
import {
	MAX_ROWS,
	visibleRows,
	type WorkloadRow,
	workloadRows,
} from "./dailyWorkloadRows";
import { ScrollPopover } from "./ScrollPopover";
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
const rowClass =
	"grid grid-cols-[7rem_minmax(0,1fr)_auto] items-baseline gap-x-4 border-b border-line py-3.5 last:border-0";

function Row({ data, row }: { data: SprintBurndown; row: WorkloadRow }) {
	const { days, start, unit } = data;
	const time = unit === "time";
	const amount = (n: number) => (time ? figure(n, unit) : tasks(n));
	const first = days[row.from];
	const lastDay = days[row.to];
	const prev = days[row.from - 1];
	const before = time
		? (prev?.minutes?.remaining ?? start.minutes ?? 0)
		: (prev?.tasks.remaining ?? start.remaining);
	const current = lastDay.minutes ?? lastDay.tasks;
	const count = row.to - row.from + 1;
	const remaining = (
		<div className="text-right">
			<strong className="text-sm font-medium text-label">
				{amount(current.remaining)} remaining
			</strong>
			{lastDay.unestimated ? (
				<span className="block text-xs text-label">
					{missing(lastDay.unestimated)}
				</span>
			) : null}
		</div>
	);
	if (count > 1) {
		const done = first.minutes ?? first.tasks;
		const completed =
			time && !done.completed
				? tasks(first.tasks.completed)
				: figure(done.completed, unit);
		return (
			<li className={rowClass}>
				<span className="text-sm text-label">
					<time dateTime={first.date}>{dayLabel(first.date)}</time>
					{" – "}
					<time dateTime={lastDay.date}>{dayLabel(lastDay.date)}</time>
				</span>
				<div>
					<span className="text-sm text-label">
						{done.completed > 0 || first.tasks.completed > 0
							? `−${completed} completed per day`
							: "No changes"}
					</span>
					<span className="block text-sm text-label">
						{count} days
						{done.completed > 0 || first.tasks.completed > 0
							? ", no scope change"
							: ""}
					</span>
				</div>
				{remaining}
			</li>
		);
	}
	const day = first;
	const today = day.minutes ?? day.tasks;
	// The log may include both reopening and removing the same task.
	const delta = today.remaining - before;
	const events = changes.filter(([key]) => today[key] || day.tasks[key]);
	const active =
		events.length > 0 ||
		(prev?.unestimated ?? start.unestimated) !== day.unestimated ||
		delta !== 0;
	return (
		<li className={rowClass}>
			<time dateTime={day.date} className="text-sm text-label">
				{dayLabel(day.date)}
			</time>
			<div>
				<span
					className={`text-base font-semibold ${delta > 0 ? "text-cat-peach-700" : active ? "text-content" : "text-label"}`}
				>
					{delta
						? `${sign(delta)}${amount(Math.abs(delta))} net`
						: active
							? "No net change"
							: "No changes"}
				</span>
				{events.length > 0 && (
					<div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-1 text-sm text-label">
						{events.map(([key, direction]) => {
							const value = today[key] * direction;
							const taskCount = day.tasks[key];
							return (
								<span key={key}>
									{" "}
									{sign(value || direction)}
									{value ? figure(Math.abs(value), unit) : tasks(taskCount)}{" "}
									{key === "reestimated" ? "re-estimated" : key}
									{time &&
										value !== 0 &&
										taskCount > 0 &&
										` (${tasks(taskCount)})`}
								</span>
							);
						})}
					</div>
				)}
			</div>
			{remaining}
		</li>
	);
}

/** Every day, one row each, in a panel that scrolls instead of growing the page. */
function AllDays({ data }: { data: SprintBurndown }) {
	const total = data.days.length;
	return (
		<div className="mt-2">
			<ScrollPopover
				triggerText={`View all ${total} days`}
				triggerLabel={`View all ${total} days of workload changes`}
				dialogLabel="All daily workload changes"
			>
				<ol aria-label="All daily workload changes">
					{data.days.map((day, i) => (
						<Row key={day.date} data={data} row={{ from: i, to: i }} />
					))}
				</ol>
			</ScrollPopover>
		</div>
	);
}

export function DailyWorkloadChanges({ data }: { data: SprintBurndown }) {
	const { start, unit } = data;
	const time = unit === "time";
	const rows = workloadRows(data);
	return (
		<section className="min-w-0 text-sm tabular-nums">
			<h4 className="font-semibold text-strong">Daily workload changes</h4>
			<p className="mt-0.5 text-[12px] text-label">
				{time ? figure(start.minutes ?? 0, unit) : tasks(start.remaining)} at
				sprint start
				{missing(start.unestimated)}
			</p>
			<div aria-hidden className={`${rowClass} mt-3 border-b-2 text-label`}>
				<span>Date</span>
				<span>Change</span>
				<span className="text-right">Remaining</span>
			</div>
			<ol aria-label="Daily workload changes">
				{visibleRows(rows).map((row) => (
					<Row key={data.days[row.from].date} data={data} row={row} />
				))}
			</ol>
			{rows.length > MAX_ROWS && <AllDays data={data} />}
		</section>
	);
}
