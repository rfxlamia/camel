import { Link } from "react-router";
import {
	buttonGhostClass,
	buttonSecondaryClass,
} from "../../shared/atomClasses";
import { StatusGlyph, statusGlyphSpec } from "../../shared/TrackerGlyphs";
import { taskPath, useTaskLink } from "../../shared/taskLink";
import { UserAvatar } from "../../shared/UserAvatar";
import { ConvertButton } from "./convertContext";
import { EstimateNote } from "./EstimateNote";
import type { TrackerVocabulary, WorkItem } from "./trackerTypes";
import { TrashButton } from "./trashContext";
import { type SubtaskSource, useSubtasks } from "./useSubtasks";

const SHOWN_ASSIGNEES = 3;

/** A Task's Subtasks, each linking to its own detail page. */
export function SubtaskRows({
	subtasks,
	failed,
	reload,
	statuses,
	showEstimates = false,
}: Omit<ReturnType<typeof useSubtasks>, "subtasks" | "loads"> & {
	subtasks: readonly WorkItem[] | null;
	/** Gives a started status its share of the flow; optional. */
	statuses?: TrackerVocabulary[];
	/** Adds the time each takes (#410). */
	showEstimates?: boolean;
}) {
	return (
		<>
			{failed && (
				<div
					role="alert"
					className="flex flex-wrap items-center gap-3 py-2 text-sm"
				>
					<p className="text-error-900">Couldn't load Subtasks.</p>
					<button
						type="button"
						onClick={reload}
						className={buttonSecondaryClass}
					>
						Try again
					</button>
				</div>
			)}
			{!failed && subtasks === null && (
				<p role="status" className="py-2 text-muted text-sm">
					Loading Subtasks…
				</p>
			)}
			{subtasks !== null && subtasks.length > 0 && (
				<ul className="divide-y divide-line">
					{subtasks.map((subtask) => (
						<li key={subtask.id} className="flex items-center gap-1">
							<div className="min-w-0 flex-1">
								<SubtaskLink
									subtask={subtask}
									statuses={statuses}
									showEstimate={showEstimates}
								/>
							</div>
							{!subtask.projectArchived && (
								<>
									<ConvertButton
										compact
										type="subtask"
										item={subtask}
										className={buttonGhostClass}
									/>
									<TrashButton
										compact
										type="subtask"
										item={subtask}
										className={buttonGhostClass}
									/>
								</>
							)}
						</li>
					))}
				</ul>
			)}
		</>
	);
}

function SubtaskLink({
	subtask,
	statuses,
	showEstimate,
}: {
	subtask: WorkItem;
	statuses?: TrackerVocabulary[];
	showEstimate: boolean;
}) {
	const taskLink = useTaskLink();
	const { key, title, status, assignees } = subtask;
	const known = statuses?.some(({ id }) => id === status.id);
	const names = assignees.map(({ displayName }) => displayName).join(", ");
	return (
		<Link
			{...taskLink(taskPath(key))}
			className="flex min-h-10 items-center gap-2 rounded-field px-2 py-1.5 text-sm hover:bg-subtle focus-visible:outline-2 focus-visible:outline-focus any-pointer-coarse:min-h-11"
		>
			<StatusGlyph
				spec={statusGlyphSpec(
					known && statuses ? statuses : [status],
					status.id,
				)}
			/>
			<span className="shrink-0 text-muted text-xs tabular-nums">{key}</span>{" "}
			<span className="min-w-0 flex-1 truncate" title={title}>
				{title}
			</span>{" "}
			{showEstimate && <EstimateNote item={subtask} />}{" "}
			<span className="max-w-28 shrink-0 truncate text-muted text-xs">
				{status.name}
			</span>{" "}
			{assignees.length > 0 && (
				<span className="flex shrink-0 -space-x-1" title={names}>
					<span className="sr-only">Assigned to {names}</span>
					{assignees.slice(0, SHOWN_ASSIGNEES).map((user) => (
						<UserAvatar
							key={user.id}
							userId={user.id}
							name={user.displayName}
							size={20}
						/>
					))}
					{assignees.length > SHOWN_ASSIGNEES && (
						<span aria-hidden className="pl-2 text-muted text-xs">
							+{assignees.length - SHOWN_ASSIGNEES}
						</span>
					)}
				</span>
			)}
		</Link>
	);
}

/** The rows below an expanded Task in a List; loaded when they open. */
export function ExpandedSubtasks({
	source,
	task,
	statuses,
}: {
	source: SubtaskSource;
	task: Pick<WorkItem, "id" | "key">;
	statuses?: TrackerVocabulary[];
}) {
	const list = useSubtasks(source, task.id, task.key);
	return <SubtaskRows {...list} statuses={statuses} />;
}
