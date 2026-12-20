import { createContext, useContext } from "react";
import type {
	TrackerProject,
	TrackerVocabulary,
	WorkItem,
	WorkspaceMember,
} from "../../types";
import TrackerRow from "./TrackerRow";
import type { TrackerAuxiliaryLoadState } from "./trackerAuxiliaryState";

export interface ListEditors {
	statuses: TrackerVocabulary[];
	priorities: TrackerVocabulary[];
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

export const ListEditorContext = createContext<ListEditors | null>(null);
export function ListRow({
	item,
	showStatusLabel = true,
}: {
	item: WorkItem;
	showStatusLabel?: boolean;
}) {
	const editors = useContext(ListEditorContext);
	if (!editors) throw new Error("ListRow requires ListEditorContext");
	const {
		statuses,
		priorities,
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
	} = editors;
	return (
		<TrackerRow
			item={item}
			statuses={statuses}
			priorities={priorities}
			showStatusLabel={showStatusLabel}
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
						onPhaseChange: (phaseId: number) => onPhaseChange(item, phaseId),
					}
				: {})}
			members={members}
			labels={labels}
			labelsLoadState={labelsLoadState}
			membersLoadState={membersLoadState}
			onAssigneeToggle={(toggledId) => onAssigneeToggle(item, toggledId)}
			onLabelToggle={(toggledId) => onLabelToggle(item, toggledId)}
		/>
	);
}
