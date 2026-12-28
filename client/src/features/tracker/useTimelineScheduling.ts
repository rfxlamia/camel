import { useEffect, useState } from "react";
import type { DateSpan, DragMode } from "../../shared/gantt/ganttDates";
import { rescheduleChange, saveSchedule } from "./timelineReschedule";
import type { ItemPatchContext } from "./trackerItemPatch";
import type { WorkItem } from "./trackerTypes";

function datesFor(item: WorkItem, start: string | null, end: string | null) {
	return item.source === "board"
		? { startDate: start, dueDate: end }
		: { startDate: start, endDate: end };
}

export function useTimelineScheduling(
	ctx: ItemPatchContext,
	enqueue: (key: string, task: () => Promise<void>) => void,
	projectId: number | null,
) {
	const [saved, setSaved] = useState<{
		before: WorkItem;
		after: WorkItem;
		workspace: number | null;
	} | null>(null);
	useEffect(() => {
		if (!saved) return;
		const timeout = setTimeout(() => setSaved(null), 6000);
		return () => clearTimeout(timeout);
	}, [saved]);
	function remember(before: WorkItem, after: WorkItem) {
		setSaved({ before, after, workspace: ctx.workspaceId });
	}
	function scheduleItem(item: WorkItem, dates: DateSpan) {
		enqueue(item.key, () =>
			saveSchedule(
				ctx,
				item,
				(current) => {
					if (current.startDate || current.endDate || current.dueDate)
						return null;
					return datesFor(current, dates.start, dates.end);
				},
				remember,
			),
		);
	}
	function rescheduleItem(item: WorkItem, mode: DragMode, days: number) {
		enqueue(item.key, () =>
			saveSchedule(
				ctx,
				item,
				(current) => rescheduleChange(current, mode, days),
				remember,
			),
		);
	}
	const undoSchedule =
		saved &&
		saved.workspace === ctx.workspaceId &&
		saved.before.projectId === projectId
			? () => {
					const { before, after } = saved;
					setSaved(null);
					enqueue(after.key, () =>
						saveSchedule(ctx, after, (current) => {
							if (current.version !== after.version) {
								ctx.showToast(
									"The task changed. Its schedule was left as is.",
									"warning",
								);
								return null;
							}
							const end =
								before.source === "board" ? before.dueDate : before.endDate;
							return datesFor(before, before.startDate ?? null, end ?? null);
						}),
					);
				}
			: null;
	return { scheduleItem, rescheduleItem, undoSchedule };
}
