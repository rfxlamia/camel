import { Flag } from "lucide-react";
import { useRef, useState } from "react";
import { Link } from "react-router";
import { labelColorClasses } from "../../shared/labelColors";
import { StatusGlyph, statusGlyphSpec } from "../../shared/TrackerGlyphs";
import { TrackerPropertyPicker } from "../../shared/TrackerPropertyPicker";
import { formatDateRange } from "../../shared/trackerUtils";
import { UserAvatar } from "../../shared/UserAvatar";
import {
	TrackerRowKebabMenu,
	type TrackerRowKebabMenuProps,
} from "./TrackerRowKebabMenu";
import type { TrackerItemChanges } from "./trackerItemChanges";
import type { TrackerVocabulary, WorkItem } from "./trackerTypes";
export type UnifiedListCatalogs = Pick<
	TrackerRowKebabMenuProps,
	| "projects"
	| "priorities"
	| "labels"
	| "members"
	| "labelsLoadState"
	| "membersLoadState"
>;

export function UnifiedListMetadata({
	item,
	catalogs,
	changes,
	statuses,
	columnPicker,
}: {
	item: WorkItem;
	catalogs: UnifiedListCatalogs;
	changes: TrackerItemChanges;
	statuses: TrackerVocabulary[];
	columnPicker?: TrackerRowKebabMenuProps["columnPicker"];
}) {
	const anchorRef = useRef<HTMLButtonElement>(null);
	const [open, setOpen] = useState(false);
	const [statusOpen, setStatusOpen] = useState(false);
	return (
		<>
			{item.status && statuses.length > 0 && (
				<div className="group/status relative shrink-0">
					<TrackerPropertyPicker
						variant="inline"
						placeholder="Status"
						icon={
							<StatusGlyph spec={statusGlyphSpec(statuses, item.status.id)} />
						}
						searchPlaceholder="Change status…"
						triggerTitle={item.status.name}
						triggerLabel={`Status for ${item.key}: ${item.status.name}`}
						options={statuses.map((status) => ({
							id: String(status.id),
							label: status.name,
							selected: status.id === item.status.id,
						}))}
						open={statusOpen}
						onOpenChange={setStatusOpen}
						onSelect={(id) => changes.changeStatus(item, Number(id))}
					/>
					{!statusOpen && (
						<span
							aria-hidden
							className="pointer-events-none absolute right-0 bottom-full z-10 hidden w-max max-w-40 rounded-md bg-ink px-2 py-1 text-xs text-white group-has-[:focus-visible]/status:block"
						>
							{item.status.name}
						</span>
					)}
				</div>
			)}
			<button
				type="button"
				ref={anchorRef}
				aria-label={`More properties for ${item.key}`}
				aria-haspopup="dialog"
				aria-expanded={open}
				className="mr-2 size-8 rounded-field hover:bg-subtle focus-visible:outline-focus"
				onClick={() => setOpen(!open)}
			>
				<span aria-hidden>⋯</span>
			</button>
			{open && (
				<TrackerRowKebabMenu
					columnPicker={columnPicker}
					{...catalogs}
					anchorRef={anchorRef}
					idPrefix={`list-properties-${item.key}`}
					item={
						item.source === "board" ? { ...item, endDate: item.dueDate } : item
					}
					open={open}
					onOpenChange={setOpen}
					onDateChange={(dates) => changes.changeDate(item, dates)}
					onPriorityChange={(id) => changes.changePriority(item, id)}
					onProjectChange={(id) => changes.changeProject(item, id)}
					onPhaseChange={(id) => changes.changePhase(item, id)}
					onAssigneeToggle={(id) => changes.changeAssignee(item, id)}
					onLabelToggle={(id) => changes.changeLabel(item, id)}
				/>
			)}
		</>
	);
}

export function itemDetailPath(item: WorkItem) {
	return item.source === "board"
		? `/board/card/${item.id}`
		: `/tracker/${encodeURIComponent(item.key)}`;
}

export function UnifiedListRow({
	item,
	...props
}: Parameters<typeof UnifiedListMetadata>[0]) {
	const date = item.source === "board" ? item.dueDate : item.endDate;
	const label = item.labels?.[0];

	const owner = item.assignees?.[0];
	return (
		<div
			data-testid={`tracker-row-${item.key}`}
			className="flex min-w-0 flex-1 flex-wrap items-center gap-1 hover:bg-subtle @2xl:flex-nowrap @2xl:gap-2"
		>
			<Link
				to={itemDetailPath(item)}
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
}
