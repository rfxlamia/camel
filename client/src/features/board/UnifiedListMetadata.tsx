import { useRef, useState } from "react";
import {
	type TrackerItemChanges,
	TrackerRowKebabMenu,
	type TrackerRowKebabMenuProps,
	type WorkItem,
} from "../tracker";

export type UnifiedListCatalogs = Pick<
	TrackerRowKebabMenuProps,
	"projects" | "priorities" | "labels" | "members"
>;

export function UnifiedListMetadata({
	item,
	catalogs,
	changes,
}: {
	item: WorkItem;
	catalogs: UnifiedListCatalogs;
	changes: TrackerItemChanges;
}) {
	const anchorRef = useRef<HTMLButtonElement>(null);
	const [open, setOpen] = useState(false);
	return (
		<>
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
