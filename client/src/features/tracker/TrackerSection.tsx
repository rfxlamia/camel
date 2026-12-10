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

/**
 * A group band and the rows beneath it. No card chrome — the band alone carries
 * the grouping, so an empty group costs one thin line instead of an empty box.
 * The band is grouping-agnostic: only the leading glyph changes.
 */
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
		<section className="border-neutral-200 border-b last:border-b-0">
			<div className="flex min-h-11 items-stretch gap-2 bg-neutral-100/80 px-4 md:px-6">
				<button
					type="button"
					data-testid={`toggle-section-${group.label}`}
					aria-expanded={!collapsed}
					onClick={onToggle}
					className="flex min-w-0 flex-1 items-center gap-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
				>
					<ChevronRight
						size={13}
						className={`shrink-0 text-neutral-500 transition-transform duration-150 ${
							collapsed ? "" : "rotate-90"
						}`}
						aria-hidden
					/>
					<TrackerGroupGlyph
						group={group}
						statuses={statuses}
						priorities={priorities}
					/>
					<span className="truncate font-semibold text-neutral-600 text-xs uppercase tracking-wide">
						{group.label}
					</span>
					<span className="text-neutral-600 text-xs tabular-nums">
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
				<div className="divide-y divide-neutral-200/70 bg-white">
					{group.items.map((item) => (
						<TrackerRow
							key={item.key}
							item={item}
							statuses={statuses}
							priorities={priorities}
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
