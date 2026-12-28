import { Link } from "react-router";
import { api } from "../../api";
import {
	AvatarStack,
	StatusGlyph,
	statusGlyphSpec,
} from "../../shared/TrackerGlyphs";
import { taskPath, useTaskLink } from "../../shared/taskLink";
import type { TrackerVocabulary, WorkItem } from "./trackerTypes";
import { useSprintFigures } from "./useSprintReport";

const taskClass =
	"flex items-center gap-2 rounded-sm py-2 pr-3 text-sm hover:bg-neutral-100 focus-visible:outline-focus";
const empty = <p className="py-2 text-sm text-neutral-700">No tasks</p>;

export function OverviewTaskRows({
	tasks,
	statuses,
}: {
	tasks: WorkItem[];
	statuses: TrackerVocabulary[];
}) {
	const link = useTaskLink();
	if (!tasks.length) return empty;
	return (
		<ul>
			{tasks.map((task) => (
				<li key={task.id}>
					<Link {...link(taskPath(task.key))} className={taskClass}>
						<span title={task.status.name} className="shrink-0">
							<span className="sr-only">{task.status.name}</span>
							<StatusGlyph
								size={15}
								spec={statusGlyphSpec(statuses, task.status.id)}
							/>
						</span>
						<span className="shrink-0 text-sm text-neutral-700">
							{task.key}
						</span>
						<span className="min-w-0 flex-1 wrap-anywhere">{task.title}</span>
						<AvatarStack members={task.assignees} />
					</Link>
				</li>
			))}
		</ul>
	);
}

export function OverviewHistory({
	workspaceId,
	id,
}: {
	workspaceId: number;
	id: number;
}) {
	const link = useTaskLink();
	const { figures, failed, retry } = useSprintFigures(
		() => api.getSprintHistory(workspaceId, id),
		[workspaceId, id],
	);
	if (failed)
		return (
			<p role="alert" className="text-sm">
				Couldn't load history.{" "}
				<button type="button" onClick={retry} className="text-primary-700">
					Try again
				</button>
			</p>
		);
	if (!figures)
		return (
			<p role="status" className="text-neutral-700 text-sm">
				Loading history…
			</p>
		);
	if (!figures.tasks.length) return empty;
	return (
		<ul>
			{figures.tasks.map((task) => {
				const outcome =
					task.outcome === "moved_on"
						? `Moved to ${task.destination ?? "No sprint"}`
						: task.outcome;
				const content = (
					<>
						<span className="min-w-0 flex-1 wrap-anywhere">
							{task.key && (
								<span className="mr-2 text-neutral-700">{task.key}</span>
							)}
							{task.title}
						</span>
						<span className="max-w-[45%] text-right text-sm text-neutral-700 first-letter:uppercase wrap-anywhere">
							{outcome}
						</span>
					</>
				);
				return (
					<li key={task.id}>
						{task.key ? (
							<Link className={taskClass} {...link(taskPath(task.key))}>
								{content}
							</Link>
						) : (
							<div className="flex items-center gap-2 py-2 pr-3 text-sm">
								{content}
							</div>
						)}
					</li>
				);
			})}
		</ul>
	);
}
