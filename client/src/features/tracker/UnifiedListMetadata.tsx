import { useRef, useState } from "react";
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
			{/* Always rendered: on closing it gives the focus back to the button. */}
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
				onProjectChange={(id) => {
					// Leaving a project asks first; that dialog replaces this menu.
					if (item.projectId != null && item.projectId !== id) setOpen(false);
					changes.changeProject(item, id);
				}}
				onPhaseChange={(id) => changes.changePhase(item, id)}
				onAssigneeToggle={(id) => changes.changeAssignee(item, id)}
				onLabelToggle={(id) => changes.changeLabel(item, id)}
			/>
		</>
	);
}
