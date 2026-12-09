import { formatDueDate, isDueOverdue } from "../../shared/boardViewUtils";
import type { WorkItem } from "../../types";
import { trackerColumns } from "./TrackerListColumns";

export function TrackerRowBoardDueDate({ item }: { item: WorkItem }) {
	const { dueDate, doneAt, key } = item;
	const overdue =
		dueDate != null &&
		isDueOverdue({ dueDate, doneAt: doneAt ?? null } as Parameters<
			typeof isDueOverdue
		>[0]);
	const testId = `row-board-due-${key}`;
	return (
		<span
			className={`pointer-events-none hidden shrink-0 truncate text-right text-xs tabular-nums md:block ${trackerColumns.dates}`}
		>
			{dueDate ? (
				<time
					data-testid={testId}
					dateTime={dueDate}
					className={`inline-flex items-center rounded px-1.5 py-0.5 font-medium ${
						overdue
							? "bg-error-100 text-error-900"
							: "bg-neutral-100 text-neutral-600"
					}`}
				>
					{formatDueDate(dueDate)}
				</time>
			) : (
				<span data-testid={testId} className="text-neutral-600">
					No due date
				</span>
			)}
		</span>
	);
}
