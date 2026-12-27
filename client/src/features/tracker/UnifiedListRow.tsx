import { ChevronDown, Flag } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { Link } from "react-router";
import { labelColorClasses } from "../../shared/labelColors";
import {
	hasSubtasks,
	SubtaskProgress,
	subtaskProgressText,
} from "../../shared/SubtaskProgress";
import { taskPath, useTaskLink } from "../../shared/taskLink";
import { formatDateRange } from "../../shared/trackerUtils";
import { UserAvatar } from "../../shared/UserAvatar";
import { workItemSourcePath } from "../../shared/workItemPath";
import { ExpandedSubtasks } from "./SubtaskRows";
import { UnifiedListMetadata } from "./UnifiedListMetadata";
import type { SubtaskSource } from "./useSubtasks";

export function UnifiedListRow({
	item,
	subtaskSource,
	frame,
	cardPanel = false,
	...props
}: Parameters<typeof UnifiedListMetadata>[0] & {
	subtaskSource: SubtaskSource;
	/** Wraps the Task's own line, without the Subtasks that open below it. */
	frame?: (line: ReactNode) => ReactNode;
	/** Opens a Task that has a column in the Board's card panel. */
	cardPanel?: boolean;
}) {
	const subtasksId = useId();
	const taskLink = useTaskLink();
	const [expanded, setExpanded] = useState(false);
	const counts = hasSubtasks(item.subtasks) ? item.subtasks : null;
	const date = item.source === "board" ? item.dueDate : item.endDate;
	const label = item.labels?.[0];

	const owner = item.assignees?.[0];
	const line = (
		<div
			data-testid={`tracker-row-${item.key}`}
			className="flex min-w-0 flex-wrap items-center gap-1 hover:bg-subtle @2xl:flex-nowrap @2xl:gap-2"
		>
			<Link
				{...taskLink(cardPanel ? workItemSourcePath(item) : taskPath(item.key))}
				className="flex min-w-0 flex-1 items-center gap-2 px-3 @max-2xl:basis-[calc(100%-6rem)] py-3 text-sm focus-visible:outline-focus"
			>
				<span className="max-w-[40%] shrink-0 truncate text-xs text-muted @2xl:min-w-14">
					{item.key}
				</span>
				<span className="truncate font-semibold" title={item.title}>
					{item.title}
				</span>
				{label && (
					<span
						className={`hidden max-w-24 shrink-0 truncate rounded-full px-2 py-1 text-xs @3xl:block ${labelColorClasses(label.colour)}`}
					>
						{label.name}
					</span>
				)}
			</Link>
			{counts && (
				<button
					type="button"
					aria-expanded={expanded}
					aria-controls={expanded ? subtasksId : undefined}
					aria-label={`Subtasks of ${item.key}: ${subtaskProgressText(counts)}`}
					onClick={() => setExpanded(!expanded)}
					className="order-last ml-3 inline-flex min-h-8 shrink-0 items-center gap-1 rounded-field px-1.5 hover:bg-subtle focus-visible:outline-focus @max-2xl:mb-2 @2xl:order-none @2xl:ml-0"
				>
					<ChevronDown
						size={14}
						aria-hidden
						className={`shrink-0 text-muted ${expanded ? "" : "-rotate-90"}`}
					/>
					<SubtaskProgress counts={counts} />
				</button>
			)}
			<div className="order-last ml-3 empty:hidden @max-2xl:mb-2 @max-2xl:max-w-32 @2xl:order-none @2xl:ml-0 @2xl:w-24 @2xl:shrink-0 @2xl:empty:block">
				{item.priority && (
					<span
						className={`flex w-fit max-w-full items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold ${labelColorClasses(item.priority.colour)}`}
					>
						<Flag size={12} aria-hidden className="shrink-0" />
						<span className="truncate">{item.priority.name}</span>
					</span>
				)}
			</div>
			<time
				dateTime={date ?? undefined}
				className="order-last w-16 shrink-0 text-xs text-muted empty:hidden @max-2xl:mb-2 @2xl:order-none @2xl:empty:block"
			>
				{date && formatDateRange(null, date)}
			</time>
			<div className="hidden w-6 shrink-0 @2xl:block">
				{owner && (
					<UserAvatar userId={owner.id} name={owner.displayName} size={24} />
				)}
			</div>
			<UnifiedListMetadata item={item} {...props} />
		</div>
	);
	return (
		<div className="min-w-0 flex-1">
			{frame ? frame(line) : line}
			{counts && expanded && (
				<div
					id={subtasksId}
					data-subtasks
					className={`border-line border-t pr-3 ${frame ? "pl-8 @2xl:pl-19" : "pl-8"}`}
				>
					<ExpandedSubtasks
						source={subtaskSource}
						task={item}
						statuses={props.statuses}
					/>
				</div>
			)}
		</div>
	);
}
