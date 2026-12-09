import { ArrowUpRight } from "lucide-react";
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
import { MY_WORK_GROUP_LABELS, MY_WORK_GROUP_STYLE } from "./myWorkGroupStyle";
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
	return `${item.workspaceId}-${item.source}-${item.key}`;
}

function StatusMark({ group }: { group: MyWorkStatusGroup }) {
	const StatusIcon = MY_WORK_GROUP_STYLE[group].icon;
	return (
		<span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-neutral-100 text-primary-700">
			<StatusIcon size={16} aria-hidden />
		</span>
	);
}

function RowIdentityMeta({
	item,
	badge,
	statusLabel,
}: {
	item: MyWorkItem;
	badge: string;
	statusLabel: string | null;
}) {
	return (
		<span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
			<span className="shrink-0 font-mono text-neutral-600 text-xs tabular-nums">
				{item.key}
			</span>
			{statusLabel && (
				<span
					className={`max-w-[12rem] ${tagClass} ${badge}`}
					data-testid={`my-work-status-${rowIdentity(item)}`}
				>
					{statusLabel}
				</span>
			)}
		</span>
	);
}

function RowSummary({
	item,
	view,
	showWorkspace,
	tagsId,
}: {
	item: MyWorkItem;
	view: RowView;
	showWorkspace: boolean;
	tagsId: string;
}) {
	return (
		<span className="min-w-0 flex-1">
			<span
				className="block truncate font-medium text-neutral-900 text-sm leading-snug"
				title={item.title}
			>
				{item.title}
			</span>
			<span className="mt-1 block">
				<RowIdentityMeta
					item={item}
					badge={STATUS_BADGE[view.group]}
					statusLabel={view.statusLabel}
				/>
			</span>
			<RowTags id={tagsId} item={item} />
			{showWorkspace && (
				<span
					className="mt-1 block min-w-0 max-w-[16rem] truncate text-neutral-600 text-xs"
					title={view.workspaceName}
				>
					{view.workspaceName}
				</span>
			)}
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

export function RowButton({
	item,
	compact,
	view,
	showWorkspace,
	onActivate,
}: {
	item: MyWorkItem;
	compact: boolean;
	view: RowView;
	showWorkspace: boolean;
	onActivate: () => void;
}) {
	const tagsId = useId();
	return (
		<button
			type="button"
			onClick={onActivate}
			aria-label={`Open ${item.key} ${item.title}`}
			aria-describedby={hasRowTags(item) ? tagsId : undefined}
			className={`group/row relative flex min-w-0 flex-1 items-start gap-3 bg-white text-left transition-colors hover:bg-primary-100/35 active:bg-primary-100/55 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary-600 motion-reduce:transition-none ${
				compact ? "px-3 py-2.5" : "px-4 py-3 md:px-5"
			}`}
		>
			<span
				data-testid="my-work-accent"
				className="absolute inset-y-0 left-0 w-0.5 bg-primary-600 opacity-0 transition-opacity motion-reduce:transition-none group-hover/row:opacity-100 group-focus-visible/row:opacity-100"
				aria-hidden
			/>
			<StatusMark group={view.group} />
			<RowSummary
				item={item}
				view={view}
				showWorkspace={showWorkspace}
				tagsId={tagsId}
			/>
			<RowDueMeta
				formatted={formatDueDate(view.dueValue)}
				tone={view.dueTone}
				assignees={item.assignees}
			/>
			<span
				className="flex shrink-0 items-center gap-1 text-primary-700 sm:hidden"
				aria-hidden
			>
				<ArrowUpRight size={15} />
			</span>
		</button>
	);
}
