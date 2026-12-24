import { Flag, ListChecks } from "lucide-react";
import { tagClass } from "../../shared/atomClasses";
import { labelColorClasses, labelToneClass } from "../../shared/labelColors";
import type { MyWorkItem } from "../../shared/myWorkTypes";
import { subtaskOfText } from "../../shared/SubtaskProgress";
import { UserAvatar } from "../../shared/UserAvatar";

const MAX_LABELS = 2;
const MAX_AVATARS = 3;

/** True when the row has any tag RowTags would render. */
export function hasRowTags(item: MyWorkItem): boolean {
	return (
		Boolean(item.parent) ||
		item.priority !== null ||
		item.labels.length > 0 ||
		(item.checklist?.total ?? 0) > 0
	);
}

function ChecklistProgress({ done, total }: { done: number; total: number }) {
	const percent = Math.min(100, Math.max(0, Math.round((done / total) * 100)));
	return (
		<span
			data-testid="my-work-checklist"
			className="inline-flex items-center gap-1.5 text-neutral-600 text-xs tabular-nums"
		>
			<ListChecks size={12} aria-hidden />
			<span
				className="h-1.5 w-10 overflow-hidden rounded-full bg-neutral-200"
				aria-hidden
			>
				<span
					data-testid="my-work-checklist-fill"
					className="block h-full rounded-full bg-primary-600"
					style={{ width: `${percent}%` }}
				/>
			</span>
			<span aria-hidden>
				{done}/{total}
			</span>
			<span className="sr-only">
				Checklist: {done} of {total} done
			</span>
		</span>
	);
}

/**
 * Priority, labels and checklist progress, laid out inline in the row's meta
 * line (`display: contents`). The row button's aria-label replaces its
 * content, so the button points here with aria-describedby (`id`) and all
 * meaning lives in visible or sr text.
 */
export function RowTags({ id, item }: { id: string; item: MyWorkItem }) {
	if (!hasRowTags(item)) return null;
	const shown = item.labels.slice(0, MAX_LABELS);
	const hidden = item.labels.slice(MAX_LABELS);
	const checklist = item.checklist;
	return (
		<span id={id} className="contents">
			{item.parent && (
				<span
					className="min-w-0 max-w-full truncate text-neutral-600"
					title={subtaskOfText(item.parent)}
				>
					{subtaskOfText(item.parent)}
				</span>
			)}
			{item.priority && (
				<span
					data-testid="my-work-priority"
					className={`inline-flex max-w-[8rem] items-center gap-1 font-semibold text-xs ${labelToneClass(item.priority.colour)}`}
				>
					<Flag size={11} className="shrink-0" aria-hidden />
					<span className="sr-only">Priority: </span>
					<span className="truncate">{item.priority.name}</span>
				</span>
			)}
			{shown.map((label) => (
				<span
					key={label.id}
					className={`${tagClass} block max-w-[8rem] truncate ${labelColorClasses(label.colour)}`}
					title={label.name}
				>
					{label.name}
				</span>
			))}
			{hidden.length > 0 && (
				<span
					data-testid="my-work-more-labels"
					className={`${tagClass} bg-neutral-100 text-neutral-700`}
					title={hidden.map((label) => label.name).join(", ")}
				>
					<span aria-hidden>+{hidden.length}</span>
					<span className="sr-only">
						{hidden.length} more {hidden.length === 1 ? "label" : "labels"}:{" "}
						{hidden.map((label) => label.name).join(", ")}
					</span>
				</span>
			)}
			{checklist && checklist.total > 0 && (
				<ChecklistProgress done={checklist.done} total={checklist.total} />
			)}
		</span>
	);
}

/** Up to three overlapping assignee avatars, then a +N chip. */
export function RowAvatars({
	assignees,
}: {
	assignees: MyWorkItem["assignees"];
}) {
	if (assignees.length === 0) return null;
	const hidden = assignees.slice(MAX_AVATARS);
	return (
		<span className="flex -space-x-1.5">
			{assignees.slice(0, MAX_AVATARS).map((assignee) => (
				<UserAvatar
					key={assignee.id}
					userId={assignee.id}
					name={assignee.displayName}
					size={22}
					className="border-2 border-white"
					title={`Assigned to ${assignee.displayName}`}
					label={`Assigned to ${assignee.displayName}`}
				/>
			))}
			{hidden.length > 0 && (
				<span
					data-testid="my-work-more-assignees"
					className="flex h-[22px] min-w-[22px] shrink-0 items-center justify-center rounded-full border-2 border-white bg-neutral-200 px-1 font-semibold text-xs leading-none text-neutral-700"
					title={hidden.map((assignee) => assignee.displayName).join(", ")}
				>
					<span aria-hidden>+{hidden.length}</span>
					<span className="sr-only">
						{hidden.length} more assigned:{" "}
						{hidden.map((assignee) => assignee.displayName).join(", ")}
					</span>
				</span>
			)}
		</span>
	);
}
