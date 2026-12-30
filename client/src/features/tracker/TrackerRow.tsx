import { Folder, Kanban, Signpost } from "lucide-react";
import { CardEditingIndicator } from "../../shared/CardEditingIndicator";
import {
	PriorityGlyph,
	StatusGlyph,
	statusGlyphSpec,
} from "../../shared/TrackerGlyphs";
import { TrackerPropertyPicker } from "../../shared/TrackerPropertyPicker";
import { NO_PRIORITY } from "../../shared/trackerUtils";
import type {
	TrackerProject,
	TrackerVocabulary,
	WorkItem,
	WorkspaceMember,
} from "../../types";
import { trackerColumns } from "./TrackerListColumns";
import { TrackerRowBoardDueDate } from "./TrackerRowBoardDueDate";
import { TrackerRowDatePopover } from "./TrackerRowDatePopover";
import { TrackerRowKebabTrigger } from "./TrackerRowKebabTrigger";
import { TrackerRowMemberLabelFields } from "./TrackerRowMemberLabel";
import TrackerRowShell from "./TrackerRowShell";
import type { TrackerAuxiliaryLoadState } from "./trackerAuxiliaryState";
import {
	buildTrackerRowPickerState,
	buildTrackerRowStatusOptions,
} from "./trackerRowPickerOptions";
import { useTrackerRowEditingPresence } from "./useTrackerRowEditingPresence";
import { useTrackerRowOpenPicker } from "./useTrackerRowOpenPicker";

interface Props {
	item: WorkItem;
	statuses: TrackerVocabulary[];
	priorities: TrackerVocabulary[];
	showStatusLabel?: boolean;
	onStatusChange: (statusId: number) => void;
	onDateChange?: (dates: {
		startDate: string | null;
		endDate: string | null;
	}) => void;
	onPriorityChange?: (priorityId: number | null) => void;
	projects?: TrackerProject[];
	onProjectChange?: (projectId: number) => void;
	onPhaseChange?: (phaseId: number) => void;
	members?: WorkspaceMember[];
	labels?: TrackerVocabulary[];
	labelsLoadState?: TrackerAuxiliaryLoadState;
	membersLoadState?: TrackerAuxiliaryLoadState;
	onAssigneeToggle?: (toggledId: number) => void;
	onLabelToggle?: (toggledId: number) => void;
}

export default function TrackerRow({
	item,
	statuses,
	priorities,
	showStatusLabel = true,
	onStatusChange,
	onDateChange,
	onPriorityChange,
	projects,
	onProjectChange,
	onPhaseChange,
	members,
	labels,
	labelsLoadState,
	membersLoadState,
	onAssigneeToggle,
	onLabelToggle,
}: Props) {
	const { openPicker, requestPicker, datePopoverRef, kebabRef } =
		useTrackerRowOpenPicker();
	useTrackerRowEditingPresence(item, openPicker);
	const glyph = statusGlyphSpec(statuses, item.status.id);
	const {
		selectedProject,
		selectedPhase,
		dateLabel,
		projectLabel,
		phaseLabel,
		priorityLabel,
		bars,
		projectOptions,
		phaseOptions,
		priorityOptions,
	} = buildTrackerRowPickerState({
		item,
		projects,
		priorities,
		labels,
		members,
	});
	const statusOptions = buildTrackerRowStatusOptions(statuses, item.status.id);
	const isBoardItem = item.columnId != null;
	const boardColumn = item.columnName ? `Board: ${item.columnName}` : "Board";

	return (
		<TrackerRowShell
			itemKey={item.key}
			itemTitle={item.title}
			description={
				isBoardItem
					? `Board column: ${item.columnName ?? "Unspecified"}`
					: undefined
			}
		>
			{onPriorityChange ? (
				<span
					data-testid={`row-inline-priority-${item.key}`}
					className={`pointer-events-auto hidden xl:flex xl:justify-center ${trackerColumns.action}`}
				>
					<TrackerPropertyPicker
						variant="inline"
						triggerLabel={`Priority: ${priorityLabel}`}
						placeholder="Priority"
						searchPlaceholder="Change priority…"
						icon={<PriorityGlyph bars={bars} size={13} />}
						options={priorityOptions}
						open={openPicker === "priority"}
						onOpenChange={(open) => requestPicker(open ? "priority" : null)}
						onSelect={(id) =>
							onPriorityChange(id === NO_PRIORITY ? null : Number(id))
						}
					/>
				</span>
			) : (
				<span
					className={`hidden sm:block xl:flex xl:justify-center ${trackerColumns.action}`}
					title={item.priority ? item.priority.name : "No priority"}
				>
					<PriorityGlyph bars={bars} size={13} />
				</span>
			)}
			<span
				className={`pointer-events-auto xl:flex xl:justify-center ${trackerColumns.action}`}
			>
				<TrackerPropertyPicker
					variant="inline"
					triggerLabel={`${item.status.name}, ${item.key}`}
					triggerTitle={`Tracker status: ${item.status.name}`}
					placeholder="Status"
					searchPlaceholder="Change status…"
					icon={<StatusGlyph spec={glyph} size={13} />}
					options={statusOptions}
					open={openPicker === "status"}
					onOpenChange={(open) => requestPicker(open ? "status" : null)}
					onSelect={(id) => onStatusChange(Number(id))}
				/>
			</span>
			<div className="min-w-0 flex-1">
				<div className="flex min-w-0 items-center gap-2 text-sm font-bold text-ink">
					<span className="truncate">{item.title}</span>
					{isBoardItem && <CardEditingIndicator cardId={item.id} inline />}
				</div>
				<div className="flex min-w-0 flex-wrap items-center gap-x-2 text-neutral-600 text-xs">
					<span className="font-mono tabular-nums">{item.key}</span>
					{showStatusLabel && (
						<span className="min-w-0 max-w-full wrap-anywhere">
							Tracker: {item.status.name}
						</span>
					)}
					{isBoardItem && (
						<span className="flex min-w-0 max-w-full items-start gap-1">
							<Kanban size={12} aria-hidden className="shrink-0" />
							<span
								className="min-w-0 wrap-anywhere"
								data-testid={`row-board-badge-${item.key}`}
							>
								{boardColumn}
							</span>
						</span>
					)}
				</div>
			</div>
			{projects !== undefined && onProjectChange && (
				<span
					data-testid={`row-inline-project-${item.key}`}
					className={`pointer-events-auto hidden shrink-0 xl:block ${trackerColumns.project}`}
				>
					<TrackerPropertyPicker
						placeholder="Set project"
						emptyText="+"
						value={selectedProject?.name}
						triggerLabel={`Project: ${projectLabel}`}
						icon={
							<Folder
								size={12}
								className="shrink-0 text-primary-700"
								aria-hidden
							/>
						}
						searchPlaceholder="Set project to…"
						options={projectOptions}
						open={openPicker === "project"}
						onOpenChange={(open) => requestPicker(open ? "project" : null)}
						onSelect={(id) => onProjectChange(Number(id))}
						size="row"
					/>
				</span>
			)}
			{projects !== undefined && onPhaseChange && (
				<span
					data-testid={`row-inline-phase-${item.key}`}
					className={`pointer-events-auto hidden shrink-0 xl:block ${trackerColumns.phase}`}
				>
					<TrackerPropertyPicker
						placeholder="Set phase"
						emptyText="+"
						value={selectedPhase?.name}
						triggerLabel={`Phase: ${phaseLabel}`}
						icon={
							<Signpost
								size={12}
								className="shrink-0 text-primary-700"
								aria-hidden
							/>
						}
						searchPlaceholder="Set phase to…"
						options={phaseOptions}
						open={openPicker === "phase"}
						onOpenChange={(open) => requestPicker(open ? "phase" : null)}
						onSelect={(id) => onPhaseChange(Number(id))}
						size="row"
					/>
				</span>
			)}
			<TrackerRowMemberLabelFields
				item={item}
				labels={labels}
				members={members}
				labelsLoadState={labelsLoadState}
				membersLoadState={membersLoadState}
				onLabelToggle={onLabelToggle}
				onAssigneeToggle={onAssigneeToggle}
				labelsOpen={openPicker === "labels"}
				assigneesOpen={openPicker === "assignees"}
				onLabelsOpenChange={(open) => requestPicker(open ? "labels" : null)}
				onAssigneesOpenChange={(open) =>
					requestPicker(open ? "assignees" : null)
				}
			/>
			{isBoardItem ? (
				<TrackerRowBoardDueDate item={item} />
			) : onDateChange ? (
				<span
					className={`pointer-events-auto hidden shrink-0 text-right text-neutral-600 text-xs tabular-nums xl:block ${trackerColumns.dates}`}
				>
					<TrackerRowDatePopover
						ref={datePopoverRef}
						startDate={item.startDate ?? null}
						endDate={item.endDate ?? null}
						triggerLabel={dateLabel}
						idPrefix={`tracker-row-inline-${item.key}`}
						open={openPicker === "date"}
						onOpenChange={(open) => requestPicker(open ? "date" : null)}
						onCommit={onDateChange}
					/>
				</span>
			) : (
				<time
					className={`hidden shrink-0 text-right text-neutral-600 text-xs tabular-nums xl:block ${trackerColumns.dates}`}
				>
					{new Date(item.createdAt).toLocaleDateString(undefined, {
						month: "short",
						day: "numeric",
					})}
				</time>
			)}
			<TrackerRowKebabTrigger
				item={item}
				kebabRef={kebabRef}
				openPicker={openPicker}
				requestPicker={requestPicker}
				projects={projects}
				priorities={priorities}
				labels={labels}
				members={members}
				labelsLoadState={labelsLoadState}
				membersLoadState={membersLoadState}
				{...(onDateChange ? { onDateChange } : {})}
				{...(onProjectChange ? { onProjectChange } : {})}
				{...(onPhaseChange ? { onPhaseChange } : {})}
				{...(onPriorityChange ? { onPriorityChange } : {})}
				{...(onAssigneeToggle ? { onAssigneeToggle } : {})}
				{...(onLabelToggle ? { onLabelToggle } : {})}
			/>
		</TrackerRowShell>
	);
}
