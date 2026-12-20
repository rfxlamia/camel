import { ChevronRight, Folder, Plus } from "lucide-react";
import {
	PriorityGlyph,
	priorityBars,
	StatusGlyph,
	statusGlyphSpec,
} from "../../shared/TrackerGlyphs";
import type { TrackerGroup } from "../../shared/trackerUtils";
import type {
	TrackerProject,
	TrackerVocabulary,
	WorkItem,
	WorkspaceMember,
} from "../../types";
import TrackerRow from "./TrackerRow";
import type { TrackerAuxiliaryLoadState } from "./trackerAuxiliaryState";

interface Props {
	group: TrackerGroup;
	statuses: TrackerVocabulary[];
	priorities: TrackerVocabulary[];
	collapsed: boolean;
	onToggle: () => void;
	/** Omitted when the grouping has nothing to preselect on create. */
	onCreate?: () => void;
	onStatusChange: (item: WorkItem, statusId: number) => void;
	onDateChange: (
		item: WorkItem,
		dates: { startDate: string | null; endDate: string | null },
	) => void;
	onPriorityChange?: (item: WorkItem, priorityId: number | null) => void;
	onProjectChange?: (item: WorkItem, projectId: number) => void;
	onPhaseChange?: (item: WorkItem, phaseId: number) => void;
	projects: TrackerProject[];
	members: WorkspaceMember[];
	labels: TrackerVocabulary[];
	labelsLoadState: TrackerAuxiliaryLoadState;
	membersLoadState: TrackerAuxiliaryLoadState;
	onAssigneeToggle: (item: WorkItem, toggledId: number) => void;
	onLabelToggle: (item: WorkItem, toggledId: number) => void;
}

export function TrackerGroupGlyph({
	group,
	statuses,
	priorities,
}: Pick<Props, "group" | "statuses" | "priorities">) {
	if (group.status) {
		return (
			<StatusGlyph
				spec={statusGlyphSpec(statuses, group.status.id)}
				size={13}
			/>
		);
	}
	if (group.priority) {
		return (
			<PriorityGlyph
				bars={priorityBars(priorities, group.priority.id)}
				size={13}
			/>
		);
	}
	return <Folder size={13} className="shrink-0 text-neutral-600" aria-hidden />;
}

function groupSurface({ status, projectId, priority }: TrackerGroup): string {
	if (!status) {
		if (projectId != null) return "bg-cat-sky-100";
		return priority ? "bg-cat-peach-100" : "bg-neutral-100";
	}

	if (
		status.slot === "backlog" ||
		(status.slot == null &&
			status.category === "backlog" &&
			status.name.trim().toLowerCase() === "backlog")
	) {
		return "bg-cat-sky-100";
	}

	switch (status.slot ?? status.category) {
		case "todo":
		case "backlog":
			return "bg-cat-lavender-100";
		case "in_progress":
		case "started":
			return "bg-cat-butter-100";
		case "done":
		case "completed":
			return "bg-cat-mint-100";
		default:
			return "bg-neutral-100";
	}
}

export default function TrackerSection({
	group,
	statuses,
	priorities,
	collapsed,
	onToggle,
	onCreate,
	onStatusChange,
	onDateChange,
	onPriorityChange,
	onProjectChange,
	onPhaseChange,
	projects,
	members,
	labels,
	labelsLoadState,
	membersLoadState,
	onAssigneeToggle,
	onLabelToggle,
}: Props) {
	return (
		<section className={`rounded-lg ${groupSurface(group)}`}>
			<div className="flex min-h-11 items-stretch gap-2 px-3 md:px-4">
				<button
					type="button"
					data-testid={`toggle-section-${group.label}`}
					aria-expanded={!collapsed}
					onClick={onToggle}
					className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
				>
					<ChevronRight
						size={13}
						className={`shrink-0 text-neutral-700 transition-transform duration-150 motion-reduce:transition-none ${
							collapsed ? "" : "rotate-90"
						}`}
						aria-hidden
					/>
					<span className="grid size-6 shrink-0 place-items-center rounded-full bg-white">
						<TrackerGroupGlyph
							group={group}
							statuses={statuses}
							priorities={priorities}
						/>
					</span>
					<span className="truncate font-bold text-ink text-sm">
						{group.label}
					</span>
					<span className="shrink-0 rounded-full bg-white px-1.5 py-0.5 font-semibold text-neutral-700 text-xs tabular-nums">
						{group.items.length}
					</span>
				</button>
				{onCreate && (
					<button
						type="button"
						aria-label={`Add item to ${group.label}`}
						onClick={onCreate}
						className="grid size-11 shrink-0 place-items-center rounded-md text-neutral-600 hover:bg-neutral-200 hover:text-neutral-800 active:scale-95 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-600 motion-reduce:active:scale-100"
					>
						<Plus size={14} aria-hidden />
					</button>
				)}
			</div>
			{!collapsed && group.items.length > 0 && (
				<div className="grid grid-cols-1 gap-1 px-1.5 pb-1.5">
					{group.items.map((item) => (
						<TrackerRow
							key={item.key}
							item={item}
							statuses={statuses}
							priorities={priorities}
							showStatusLabel={group.status == null}
							projects={projects}
							onStatusChange={(statusId) => onStatusChange(item, statusId)}
							{...(item.source !== "board"
								? { onDateChange: (dates) => onDateChange(item, dates) }
								: {})}
							{...(onPriorityChange
								? {
										onPriorityChange: (priorityId: number | null) =>
											onPriorityChange(item, priorityId),
									}
								: {})}
							{...(onProjectChange
								? {
										onProjectChange: (projectId: number) =>
											onProjectChange(item, projectId),
									}
								: {})}
							{...(onPhaseChange
								? {
										onPhaseChange: (phaseId: number) =>
											onPhaseChange(item, phaseId),
									}
								: {})}
							members={members}
							labels={labels}
							labelsLoadState={labelsLoadState}
							membersLoadState={membersLoadState}
							onAssigneeToggle={(toggledId) =>
								onAssigneeToggle(item, toggledId)
							}
							onLabelToggle={(toggledId) => onLabelToggle(item, toggledId)}
						/>
					))}
				</div>
			)}
		</section>
	);
}
