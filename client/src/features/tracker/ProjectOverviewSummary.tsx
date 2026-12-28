import { formatDueRange } from "../../shared/boardViewUtils";
import { isProjectOverdue, rollup } from "../../shared/trackerRollup";
import { UserAvatar } from "../../shared/UserAvatar";
import TrackerProgressBar from "./TrackerProgressBar";
import type { TrackerItem, TrackerProject } from "./trackerTypes";

export function ProjectProgress({ items }: { items: TrackerItem[] }) {
	const result = rollup(items);
	const percent =
		result.kind === "percent" ? Math.round(result.ratio * 100) : 0;
	const started = items.filter(
		(item) => !item.parent && item.status.category === "started",
	).length;
	return (
		<section aria-label="Progress" className="grid gap-3">
			<h2 className="font-semibold text-content">Project progress</h2>
			{result.kind !== "percent" ? (
				<TrackerProgressBar rollup={result} />
			) : (
				<>
					<div className="flex items-baseline gap-3 flex-wrap">
						<strong className="text-3xl tabular-nums">{percent}%</strong>
						<span className="text-sm text-muted">
							{result.completed} of {result.total}{" "}
							{result.total === 1 ? "task" : "tasks"} completed
						</span>
					</div>
					<div
						role="progressbar"
						aria-label="Progress"
						aria-valuenow={percent}
						aria-valuemin={0}
						aria-valuemax={100}
						className="flex h-2 overflow-hidden rounded-sm bg-neutral-200"
					>
						<span
							className="bg-success-500"
							style={{ width: `${result.ratio * 100}%` }}
						/>
						<span
							className="bg-primary-400"
							style={{ width: `${(started / result.total) * 100}%` }}
						/>
					</div>
					<div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted">
						<span className="flex items-center gap-2">
							<i className="size-2 rounded-full bg-success-500" />
							{result.completed} Done
						</span>
						<span className="flex items-center gap-2">
							<i className="size-2 rounded-full bg-primary-400" />
							{started} In progress
						</span>
						<span className="flex items-center gap-2">
							<i className="size-2 rounded-full bg-neutral-200" />
							{result.total - result.completed - started} Not started
						</span>
					</div>
				</>
			)}
		</section>
	);
}

export function ProjectDetails({
	project,
	items,
}: {
	project: TrackerProject;
	items: TrackerItem[];
}) {
	const managers = project.managers ?? [];
	const people = new Map<
		number,
		{ name: string; manager: boolean; assigned: boolean }
	>();
	for (const manager of managers)
		people.set(manager.userId, {
			name: manager.displayName,
			manager: true,
			assigned: false,
		});
	for (const item of items)
		for (const person of item.assignees) {
			const existing = people.get(person.id);
			if (existing) existing.assigned = true;
			else
				people.set(person.id, {
					name: person.displayName,
					manager: false,
					assigned: true,
				});
		}
	const dates = formatDueRange(project.startDate, project.endDate);
	const overdue = isProjectOverdue(project, items);
	return (
		<aside className="min-w-0 space-y-6 lg:col-start-2 lg:row-start-1 lg:row-span-2 lg:border-l lg:border-neutral-200 lg:pl-8">
			<section className="grid gap-3">
				<h2 className="font-semibold">Project details</h2>
				<dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-3 text-sm">
					{(overdue || rollup(items).kind === "percent") && (
						<>
							<dt className="text-muted">Status</dt>
							<dd className={overdue ? "text-error-900" : "text-success-900"}>
								{overdue ? "Overdue" : "On track"}
							</dd>
						</>
					)}
					<dt className="text-muted">
						{project.startDate && !project.endDate
							? "Start"
							: project.endDate && !project.startDate
								? "Target"
								: "Dates"}
					</dt>
					<dd>
						{dates ? (
							<section aria-label="Dates">{dates}</section>
						) : (
							"No dates set"
						)}
					</dd>
				</dl>
			</section>
			<section
				aria-label="Team"
				className="grid gap-3 border-t border-neutral-200 pt-5"
			>
				<h2 className="font-semibold">Team</h2>
				{people.size > 0 && (
					<ul className="grid gap-4">
						{Array.from(people, ([id, person]) => (
							<li key={id} className="flex items-center gap-3">
								<UserAvatar userId={id} name={person.name} size={32} />
								<div className="min-w-0">
									<span className="text-sm font-medium wrap-anywhere">
										{person.name}
									</span>
									<p className="text-xs text-muted">
										{person.manager
											? person.assigned
												? "Project manager · Assignee"
												: "Project manager"
											: "Assignee"}
									</p>
								</div>
							</li>
						))}
					</ul>
				)}
				{!managers.length && (
					<p className="text-muted text-sm">No project manager yet.</p>
				)}
				{!items.some((item) => item.assignees.length > 0) && (
					<p className="text-muted text-sm">No one is assigned yet.</p>
				)}
			</section>
		</aside>
	);
}
