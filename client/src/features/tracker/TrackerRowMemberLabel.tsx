import { AvatarStack, LabelDotCluster } from "../../shared/TrackerGlyphs";
import { TrackerPropertyPicker } from "../../shared/TrackerPropertyPicker";
import type {
	TrackerItem,
	TrackerVocabulary,
	WorkspaceMember,
} from "../../types";
import { useAssignmentMarks, withMarks } from "../workload";
import { trackerColumns } from "./TrackerListColumns";
import {
	type TrackerAuxiliaryLoadState,
	trackerAuxiliaryMessage,
} from "./trackerAuxiliaryState";
import {
	buildAssigneeDisplayValue,
	buildAssigneeOptions,
	buildLabelDisplayValue,
	buildLabelOptions,
} from "./trackerRowPickerOptions";

interface Props {
	item: TrackerItem;
	labels?: TrackerVocabulary[];
	members?: WorkspaceMember[];
	labelsLoadState?: TrackerAuxiliaryLoadState;
	membersLoadState?: TrackerAuxiliaryLoadState;
	onLabelToggle?: (toggledId: number) => void;
	onAssigneeToggle?: (toggledId: number) => void;
	labelsOpen: boolean;
	assigneesOpen: boolean;
	onLabelsOpenChange: (open: boolean) => void;
	onAssigneesOpenChange: (open: boolean) => void;
}

export function TrackerRowMemberLabelFields({
	item,
	labels,
	members,
	onLabelToggle,
	onAssigneeToggle,
	labelsOpen,
	assigneesOpen,
	onLabelsOpenChange,
	onAssigneesOpenChange,
	labelsLoadState,
	membersLoadState,
}: Props) {
	const effectiveLabelsLoadState =
		labelsLoadState ?? (labels === undefined ? "loading" : "ready");
	const effectiveMembersLoadState =
		membersLoadState ?? (members === undefined ? "loading" : "ready");
	const labelOptions = buildLabelOptions(labels, item);
	const labelValue = buildLabelDisplayValue(item);
	const assigneeOptions = buildAssigneeOptions(members, item);
	const assigneeValue = buildAssigneeDisplayValue(item);
	const marks = useAssignmentMarks({ cardId: item.id }, assigneesOpen);

	return (
		<>
			{labels !== undefined && onLabelToggle ? (
				<span
					data-testid={`row-inline-labels-${item.key}`}
					className={`pointer-events-auto hidden shrink-0 items-center xl:flex ${trackerColumns.labels}`}
				>
					{effectiveLabelsLoadState === "ready" && labels.length > 0 ? (
						<TrackerPropertyPicker
							placeholder="Labels"
							value={labelValue}
							triggerLabel="Labels"
							triggerTitle={`Labels: ${item.labels.map((label) => label.name).join(", ") || "None"}`}
							icon={
								<LabelDotCluster
									labels={item.labels}
									testId={`row-label-dots-${item.key}`}
								/>
							}
							searchPlaceholder="Change or add labels…"
							options={labelOptions}
							open={labelsOpen}
							onOpenChange={onLabelsOpenChange}
							onSelect={(id) => onLabelToggle(Number(id))}
							multiple
							size="row"
							iconOnly
						/>
					) : (
						<span className="w-full min-w-0 truncate px-1 text-neutral-600 text-xs">
							{trackerAuxiliaryMessage("labels", effectiveLabelsLoadState)}
						</span>
					)}
				</span>
			) : (
				<div
					className={`hidden shrink-0 items-center overflow-hidden sm:flex ${trackerColumns.labels}`}
				>
					<LabelDotCluster
						labels={item.labels}
						testId={`row-label-dots-${item.key}`}
					/>
				</div>
			)}
			{members !== undefined && onAssigneeToggle ? (
				<span
					data-testid={`row-inline-assignees-${item.key}`}
					className={`pointer-events-auto hidden shrink-0 items-center xl:flex ${trackerColumns.assignees}`}
				>
					{effectiveMembersLoadState === "ready" && members.length > 0 ? (
						<TrackerPropertyPicker
							placeholder="Assignees"
							value={assigneeValue}
							triggerLabel="Assignees"
							triggerTitle={`Assignees: ${item.assignees.map((assignee) => assignee.displayName).join(", ") || "None"}`}
							icon={
								<AvatarStack
									members={item.assignees}
									testId={`row-avatar-stack-${item.key}`}
								/>
							}
							searchPlaceholder="Assign to…"
							options={withMarks(assigneeOptions, marks)}
							open={assigneesOpen}
							onOpenChange={onAssigneesOpenChange}
							onSelect={(id) => onAssigneeToggle(Number(id))}
							multiple
							size="row"
							iconOnly
						/>
					) : (
						<span className="w-full min-w-0 truncate px-1 text-neutral-600 text-xs">
							{trackerAuxiliaryMessage("members", effectiveMembersLoadState)}
						</span>
					)}
				</span>
			) : (
				<div
					className={`hidden shrink-0 items-center justify-end overflow-hidden md:flex ${trackerColumns.assignees}`}
				>
					<AvatarStack
						members={item.assignees}
						testId={`row-avatar-stack-${item.key}`}
					/>
				</div>
			)}
		</>
	);
}
