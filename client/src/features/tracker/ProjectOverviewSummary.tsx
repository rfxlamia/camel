import { formatDueRange } from "../../shared/boardViewUtils";
import { rollup } from "../../shared/trackerRollup";
import { UserAvatar } from "../../shared/UserAvatar";
import { ProjectActivity } from "./ProjectActivity";
import TrackerProgressBar from "./TrackerProgressBar";
import type { TrackerProject, WorkItem } from "./trackerTypes";

export function ProjectProgress({ items }: { items: WorkItem[] }) {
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
						<strong className="text-[1.75rem] leading-tight tabular-nums">
							{percent}%
						</strong>
						<span className="text-[0.9375rem] text-neutral-700">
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
					<div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-neutral-700">
						{[
							{
								count: result.completed,
								label: "Done",
								color: "bg-success-500",
							},
							{ count: started, label: "In progress", color: "bg-primary-400" },
							{
								count: result.total - result.completed - started,
								label: "Not started",
								color: "bg-neutral-300",
							},
						]
							.filter((entry) => entry.count > 0)
							.map(({ count, label, color }) => (
								<span key={label} className="flex items-center gap-2">
									<i className={`size-2 rounded-full ${color}`} />
									{count} {label}
								</span>
							))}
					</div>
				</>
			)}
		</section>
	);
}

export function ProjectDetails({
	project,
	workspaceId,
	items,
}: {
	project: TrackerProject;
	workspaceId: number | null;
	items: WorkItem[];
}) {
	const avatarIds = new Map<string, number>();
	const managers = project.managers ?? [];
	const people = new Map<
		number,
		{ name: string; manager: boolean; assigned: boolean }
	>();
	for (const manager of managers) {
		if (manager.username) avatarIds.set(manager.username, manager.userId);
		people.set(manager.userId, {
			name: manager.displayName,
			manager: true,
			assigned: false,
		});
	}
	for (const item of items)
		for (const person of item.assignees) {
			avatarIds.set(person.username, person.id);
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

	return (
		<aside className="min-w-0 space-y-5 border-neutral-200 border-t pt-5 @min-[54rem]/project:border-t-0 @min-[54rem]/project:border-l @min-[54rem]/project:pt-0 @min-[54rem]/project:pl-8">
			<section className="grid gap-3">
				<h2 className="font-semibold">Project details</h2>
				<dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-3 text-sm">
					<dt className="text-neutral-700">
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
									<p className="text-sm text-neutral-700">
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
					<p className="text-neutral-700 text-sm">No project manager yet.</p>
				)}
				{!items.some((item) => item.assignees.length > 0) && (
					<p className="text-neutral-700 text-sm">No one is assigned yet.</p>
				)}
			</section>
			<ProjectActivity
				items={items}
				avatarIds={avatarIds}
				workspaceId={workspaceId}
				projectId={project.id}
			/>
		</aside>
	);
}
