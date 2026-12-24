import { ListTree } from "lucide-react";
import type { SubtaskCounts, WorkItem } from "../types";

export function hasSubtasks(
	counts: SubtaskCounts | undefined,
): counts is SubtaskCounts {
	return counts !== undefined && counts.total + counts.canceled > 0;
}

/** "1 of 3 done, 1 canceled": canceled Subtasks are never part of the total. */
export function subtaskProgressText({ done, total, canceled }: SubtaskCounts) {
	return `${done} of ${total} done${canceled > 0 ? `, ${canceled} canceled` : ""}`;
}

/** How a Subtask names its Task wherever there is room for the title. */
export function subtaskOfText(parent: NonNullable<WorkItem["parent"]>) {
	return `Subtask of ${parent.key} ${parent.title}`;
}

/** A Task's Subtask progress; nothing for a Task without Subtasks (#476). */
export function SubtaskProgress({
	counts,
}: {
	counts: SubtaskCounts | undefined;
}) {
	if (!hasSubtasks(counts)) return null;
	return (
		<span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs text-muted tabular-nums">
			<ListTree size={12} aria-hidden className="shrink-0" />
			<span aria-hidden>
				{counts.done}/{counts.total}
				{counts.canceled > 0 && ` · ${counts.canceled} canceled`}
			</span>
			<span className="sr-only">Subtasks: {subtaskProgressText(counts)}</span>
		</span>
	);
}
