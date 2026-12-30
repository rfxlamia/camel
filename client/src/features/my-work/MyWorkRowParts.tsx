import { useId } from "react";
import { tagClass } from "../../shared/atomClasses";
import type { MyWorkItem } from "../../shared/myWorkTypes";
import { RowDueMeta } from "./MyWorkRowDue";
import { hasRowTags, RowTags } from "./MyWorkRowTags";
import {
	dueTone,
	dueValueOf,
	formatDueDate,
	type MyWorkDueTone,
} from "./myWorkDueDate";
import { MY_WORK_GROUP_LABELS } from "./myWorkGroupStyle";
import { type MyWorkStatusGroup, normalizeMyWorkStatus } from "./myWorkStatus";

// Status chip tint per group (brief: semantic `-100` bg + `-900` text).
const STATUS_BADGE: Record<MyWorkStatusGroup, string> = {
	backlog: "bg-neutral-100 text-neutral-700",
	started: "bg-warning-100 text-warning-900",
	completed: "bg-success-100 text-success-900",
	canceled: "bg-error-100 text-error-900",
	other: "bg-primary-100 text-primary-800",
};

// Default status names that only repeat the group heading, so no chip.
const GROUP_ALIASES: Record<MyWorkStatusGroup, string[]> = {
	backlog: ["todo", "backlog"],
	started: ["doing"],
	completed: ["completed"],
	canceled: ["cancelled"],
	other: [],
};

export function rowIdentity(item: MyWorkItem): string {
	return `${item.workspaceId}-${item.key}`;
}

function RowSummary({
	item,
	view,
	showWorkspace,
	tagsId,
	celebrating,
}: {
	item: MyWorkItem;
	view: RowView;
	showWorkspace: boolean;
	tagsId: string;
	celebrating: boolean;
}) {
	// Done rows are struck through; a fresh Mark done fades the strike in.
	const struck = view.group === "completed";
	return (
		<span className="min-w-0 flex-1 basis-48">
			<span
				className={`line-clamp-2 break-words font-medium text-neutral-900 text-sm leading-snug ${
					struck ? "line-through decoration-neutral-500" : ""
				} ${celebrating ? "animate-strike-in motion-reduce:animate-check-fade" : ""}`}
				title={item.title}
			>
				{item.title}
			</span>
			<span
				data-testid="my-work-meta"
				className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs"
			>
				<span className="shrink-0 font-mono text-neutral-600 tabular-nums">
					{item.key}
				</span>
				{showWorkspace && (
					<span
						className="min-w-0 max-w-[12rem] truncate text-neutral-600"
						title={view.workspaceName}
					>
						{view.workspaceName}
					</span>
				)}
				{view.statusLabel && (
					<span
						className={`max-w-[12rem] ${tagClass} ${STATUS_BADGE[view.group]}`}
						data-testid={`my-work-status-${rowIdentity(item)}`}
					>
						{view.statusLabel}
					</span>
				)}
				<RowTags id={tagsId} item={item} />
			</span>
		</span>
	);
}

export interface RowView {
	group: MyWorkStatusGroup;
	dueValue: string | null;
	dueTone: MyWorkDueTone | null;
	workspaceName: string;
	statusLabel: string | null;
}

function normalizeStatusName(name: string) {
	return name
		.trim()
		.toLowerCase()
		.replace(/\s+/g, " ")
		.replace(/^to do$/, "todo");
}

function repeatsGroup(statusName: string, group: MyWorkStatusGroup) {
	const normalized = normalizeStatusName(statusName);
	return (
		normalized === normalizeStatusName(MY_WORK_GROUP_LABELS[group]) ||
		GROUP_ALIASES[group].includes(normalized)
	);
}

export function createRowView(item: MyWorkItem, now = new Date()): RowView {
	const group = normalizeMyWorkStatus(item);
	const statusName = item.status.name.trim();
	return {
		group,
		statusLabel:
			statusName && !repeatsGroup(statusName, group) ? statusName : null,
		dueValue: dueValueOf(item),
		dueTone: dueTone(item, now),
		workspaceName: item.workspaceName || item.workspace.name,
	};
}

/** The row's open action: title, meta line, due date and assignees. */
export function RowButton({
	item,
	compact,
	view,
	showWorkspace,
	celebrating = false,
	onActivate,
}: {
	item: MyWorkItem;
	compact: boolean;
	view: RowView;
	showWorkspace: boolean;
	celebrating?: boolean;
	onActivate: () => void;
}) {
	const tagsId = useId();
	return (
		<button
			type="button"
			onClick={onActivate}
			aria-label={`Open ${item.key} ${item.title}`}
			aria-describedby={hasRowTags(item) ? tagsId : undefined}
			className={`flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 pr-4 text-left transition-colors active:bg-primary-100/55 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary-600 motion-reduce:transition-none ${
				compact ? "py-2" : "py-2.5"
			}`}
		>
			<RowSummary
				item={item}
				view={view}
				showWorkspace={showWorkspace}
				tagsId={tagsId}
				celebrating={celebrating}
			/>
			<RowDueMeta
				formatted={formatDueDate(view.dueValue)}
				tone={view.dueTone}
				assignees={item.assignees}
			/>
		</button>
	);
}
