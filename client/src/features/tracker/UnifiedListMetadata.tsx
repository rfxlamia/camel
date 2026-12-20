import { useRef, useState } from "react";
import { Link } from "react-router";
import { StatusGlyph, statusGlyphSpec } from "../../shared/TrackerGlyphs";
import { TrackerPropertyPicker } from "../../shared/TrackerPropertyPicker";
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
}: {
	item: WorkItem;
	catalogs: UnifiedListCatalogs;
	changes: TrackerItemChanges;
	statuses: TrackerVocabulary[];
}) {
	const anchorRef = useRef<HTMLButtonElement>(null);
	const [open, setOpen] = useState(false);
	const [statusOpen, setStatusOpen] = useState(false);
	return (
		<>
			{item.status && statuses.length > 0 && (
				<TrackerPropertyPicker
					placeholder="Status"
					icon={
						<StatusGlyph spec={statusGlyphSpec(statuses, item.status.id)} />
					}
					searchPlaceholder="Change status…"
					value={item.status.name}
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
	return (
		<div
			data-testid={`tracker-row-${item.key}`}
			className="flex min-w-0 flex-1 items-center gap-2"
		>
			<Link
				to={itemDetailPath(item)}
				className="flex min-w-0 grow wrap-anywhere gap-3 px-4 py-3 text-sm hover:bg-subtle focus-visible:outline-focus"
			>
				<span className="text-muted">{item.key}</span>
				<span>{item.title}</span>
			</Link>
			<UnifiedListMetadata item={item} {...props} />
		</div>
	);
}
